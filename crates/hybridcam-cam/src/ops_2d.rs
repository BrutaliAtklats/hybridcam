use crate::tools::{MaterialPreset, Tool};
use crate::{MotionKind, MotionSegment, SafetyWarning, Toolpath};
use hybridcam_geom::vector::{offset_polygon_simple, signed_area};
use hybridcam_geom::{Point2, Point3, Polyline2, WorkCoordinateSystem};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ContourSide {
    Inside,
    Outside,
    OnLine,
}

#[derive(Debug, Clone, Copy)]
pub struct TabConfig {
    pub count: usize,
    pub length_mm: f64,
    pub height_mm: f64,
}

/// Generate a 2D Contour toolpath with multi-pass stepdowns, holding tabs, and safe-Z retracts.
pub fn generate_contour_2d(
    op_id: Uuid,
    contours: &[Polyline2],
    side: ContourSide,
    target_depth_mm: f64,
    tabs: Option<TabConfig>,
    tool: &Tool,
    material: MaterialPreset,
    wcs: &WorkCoordinateSystem,
) -> Toolpath {
    let cd = tool.recommended_for(material);
    let r = tool.geometry.cutting_diameter_mm() * 0.5;
    let mut segments = Vec::new();
    let mut warnings = Vec::new();

    if target_depth_mm.abs() > tool.geometry.flute_length_mm() {
        warnings.push(SafetyWarning {
            code: "FLUTE_DEPTH".into(),
            message: format!(
                "Cut depth ({:.2} mm) exceeds flute length ({:.2} mm)",
                target_depth_mm.abs(),
                tool.geometry.flute_length_mm()
            ),
        });
    }

    let stepdown = cd.stepdown_mm.max(0.2);
    let total_depth = target_depth_mm.abs();
    let passes = (total_depth / stepdown).ceil().max(1.0) as usize;
    let top_z = wcs.offset_mm.z;

    for poly in contours {
        if poly.points.len() < 2 {
            continue;
        }
        let offset_dist = match side {
            ContourSide::OnLine => 0.0,
            ContourSide::Outside => r,
            ContourSide::Inside => -r,
        };
        let path_poly = if poly.closed && offset_dist.abs() > 1e-6 {
            offset_polygon_simple(poly, offset_dist)
        } else {
            poly.clone()
        };
        if path_poly.points.is_empty() {
            continue;
        }

        let n = path_poly.points.len();
        let seg_count = if path_poly.closed { n } else { n.saturating_sub(1) };
        if seg_count == 0 {
            continue;
        }

        // Precompute cumulative perimeter arc-length so holding tabs have exact `length_mm` width
        // even on 4-point rectangles (instead of lifting an entire edge).
        let mut cum_len = Vec::with_capacity(seg_count + 1);
        cum_len.push(0.0_f64);
        for i in 0..seg_count {
            let a = path_poly.points[i];
            let b = path_poly.points[(i + 1) % n];
            let d = ((b.x - a.x).powi(2) + (b.y - a.y).powi(2)).sqrt();
            cum_len.push(cum_len[i] + d);
        }
        let total_perim = *cum_len.last().unwrap_or(&0.0);

        let tab_intervals: Vec<(f64, f64)> = if let Some(t) = tabs {
            if t.count > 0 && total_perim > t.length_mm * 1.5 {
                let half_w = (t.length_mm.max(1.0) * 0.5).min(total_perim / (t.count as f64 * 3.0));
                (0..t.count)
                    .map(|k| {
                        let center = ((k as f64 + 0.5) / t.count as f64) * total_perim;
                        ((center - half_w).max(0.0), (center + half_w).min(total_perim))
                    })
                    .collect()
            } else {
                Vec::new()
            }
        } else {
            Vec::new()
        };

        let start_xy = path_poly.points[0];
        // Safe rapid to start XY
        segments.push(MotionSegment {
            kind: MotionKind::Rapid,
            start: Point3::new(start_xy.x, start_xy.y, wcs.clearance_z_mm),
            end: Point3::new(start_xy.x, start_xy.y, wcs.retract_z_mm),
            arc_center_xy: None,
            feed_mm_min: 0.0,
        });

        for pass in 1..=passes {
            let z = top_z - (total_depth * (pass as f64) / (passes as f64));
            let prev_z = if pass == 1 {
                wcs.retract_z_mm
            } else {
                top_z - (total_depth * ((pass - 1) as f64) / (passes as f64))
            };

            // Plunge
            segments.push(MotionSegment {
                kind: MotionKind::Linear,
                start: Point3::new(start_xy.x, start_xy.y, prev_z),
                end: Point3::new(start_xy.x, start_xy.y, z),
                arc_center_xy: None,
                feed_mm_min: cd.plunge_rate_mm_min,
            });

            let tab_top_z = tabs
                .map(|t| (z + t.height_mm.max(0.2)).min(top_z))
                .unwrap_or(z);

            for i in 0..seg_count {
                let a = path_poly.points[i];
                let b = path_poly.points[(i + 1) % n];
                let s0 = cum_len[i];
                let s1 = cum_len[i + 1];
                let seg_len = s1 - s0;

                if pass == passes && !tab_intervals.is_empty() && seg_len > 1e-6 && tab_top_z > z + 1e-4 {
                    // Collect any tab intervals overlapping [s0, s1]
                    let mut overlaps: Vec<(f64, f64)> = tab_intervals
                        .iter()
                        .filter_map(|&(ts, te)| {
                            let os = ts.max(s0);
                            let oe = te.min(s1);
                            if oe > os + 1e-4 {
                                Some(((os - s0) / seg_len, (oe - s0) / seg_len))
                            } else {
                                None
                            }
                        })
                        .collect();
                    overlaps.sort_by(|u, v| u.0.partial_cmp(&v.0).unwrap_or(std::cmp::Ordering::Equal));

                    if !overlaps.is_empty() {
                        let lerp_pt = |f: f64| Point2::new(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
                        let mut cur_f = 0.0_f64;
                        for (f_start, f_end) in overlaps {
                            if f_start > cur_f + 1e-5 {
                                let p_from = lerp_pt(cur_f);
                                let p_to = lerp_pt(f_start);
                                segments.push(MotionSegment {
                                    kind: MotionKind::Linear,
                                    start: Point3::new(p_from.x, p_from.y, z),
                                    end: Point3::new(p_to.x, p_to.y, z),
                                    arc_center_xy: None,
                                    feed_mm_min: cd.feed_rate_mm_min,
                                });
                            }
                            let p_ts = lerp_pt(f_start);
                            let p_te = lerp_pt(f_end);
                            segments.push(MotionSegment {
                                kind: MotionKind::Linear,
                                start: Point3::new(p_ts.x, p_ts.y, z),
                                end: Point3::new(p_ts.x, p_ts.y, tab_top_z),
                                arc_center_xy: None,
                                feed_mm_min: cd.plunge_rate_mm_min,
                            });
                            segments.push(MotionSegment {
                                kind: MotionKind::Linear,
                                start: Point3::new(p_ts.x, p_ts.y, tab_top_z),
                                end: Point3::new(p_te.x, p_te.y, tab_top_z),
                                arc_center_xy: None,
                                feed_mm_min: cd.feed_rate_mm_min,
                            });
                            segments.push(MotionSegment {
                                kind: MotionKind::Linear,
                                start: Point3::new(p_te.x, p_te.y, tab_top_z),
                                end: Point3::new(p_te.x, p_te.y, z),
                                arc_center_xy: None,
                                feed_mm_min: cd.plunge_rate_mm_min,
                            });
                            cur_f = f_end;
                        }
                        if cur_f < 1.0 - 1e-5 {
                            let p_from = lerp_pt(cur_f);
                            segments.push(MotionSegment {
                                kind: MotionKind::Linear,
                                start: Point3::new(p_from.x, p_from.y, z),
                                end: Point3::new(b.x, b.y, z),
                                arc_center_xy: None,
                                feed_mm_min: cd.feed_rate_mm_min,
                            });
                        }
                        continue;
                    }
                }

                segments.push(MotionSegment {
                    kind: MotionKind::Linear,
                    start: Point3::new(a.x, a.y, z),
                    end: Point3::new(b.x, b.y, z),
                    arc_center_xy: None,
                    feed_mm_min: cd.feed_rate_mm_min,
                });
            }
        }

        // Retract to clearance Z
        let last_xy = if path_poly.closed {
            path_poly.points[0]
        } else {
            *path_poly.points.last().unwrap()
        };
        segments.push(MotionSegment {
            kind: MotionKind::Rapid,
            start: Point3::new(last_xy.x, last_xy.y, top_z - total_depth),
            end: Point3::new(last_xy.x, last_xy.y, wcs.clearance_z_mm),
            arc_center_xy: None,
            feed_mm_min: 0.0,
        });
    }

    let mut tp = Toolpath {
        operation_id: op_id,
        tool_number: tool.number,
        spindle_rpm: cd.spindle_rpm,
        segments,
        estimated_time_sec: 0.0,
        total_cut_distance_mm: 0.0,
        warnings,
    };
    tp.compute_metrics();
    tp
}

/// Generate a 2D Pocket toolpath using concentric inward offsets.
pub fn generate_pocket_2d(
    op_id: Uuid,
    boundary: &Polyline2,
    target_depth_mm: f64,
    tool: &Tool,
    material: MaterialPreset,
    wcs: &WorkCoordinateSystem,
) -> Toolpath {
    let cd = tool.recommended_for(material);
    let d = tool.geometry.cutting_diameter_mm();
    let stepover = (d * cd.stepover_fraction).max(0.2);
    let mut rings = Vec::new();
    let mut current = offset_polygon_simple(boundary, -d * 0.5);

    for _ in 0..100 {
        if current.points.len() < 3 || signed_area(&current.points).abs() < 0.1 {
            break;
        }
        rings.push(current.clone());
        current = offset_polygon_simple(&current, -stepover);
    }

    // Machine inside-out for climb-friendly clearing
    rings.reverse();
    generate_contour_2d(
        op_id,
        &rings,
        ContourSide::OnLine,
        target_depth_mm,
        None,
        tool,
        material,
        wcs,
    )
}

/// Generate a Peck Drilling toolpath for a list of hole centers.
pub fn generate_drill(
    op_id: Uuid,
    centers: &[Point2],
    target_depth_mm: f64,
    peck_depth_mm: f64,
    tool: &Tool,
    material: MaterialPreset,
    wcs: &WorkCoordinateSystem,
) -> Toolpath {
    let cd = tool.recommended_for(material);
    let mut segments = Vec::new();
    let total = target_depth_mm.abs();
    let peck = peck_depth_mm.max(0.5);
    let top_z = wcs.offset_mm.z;

    for &c in centers {
        segments.push(MotionSegment {
            kind: MotionKind::Rapid,
            start: Point3::new(c.x, c.y, wcs.clearance_z_mm),
            end: Point3::new(c.x, c.y, wcs.retract_z_mm),
            arc_center_xy: None,
            feed_mm_min: 0.0,
        });

        let mut z_curr = 0.0;
        while z_curr < total {
            let next_z = (z_curr + peck).min(total);
            let cut_z = top_z - next_z;
            segments.push(MotionSegment {
                kind: MotionKind::Linear,
                start: Point3::new(c.x, c.y, wcs.retract_z_mm),
                end: Point3::new(c.x, c.y, cut_z),
                arc_center_xy: None,
                feed_mm_min: cd.plunge_rate_mm_min,
            });
            segments.push(MotionSegment {
                kind: MotionKind::Rapid,
                start: Point3::new(c.x, c.y, cut_z),
                end: Point3::new(c.x, c.y, wcs.retract_z_mm),
                arc_center_xy: None,
                feed_mm_min: 0.0,
            });
            z_curr = next_z;
        }

        segments.push(MotionSegment {
            kind: MotionKind::Rapid,
            start: Point3::new(c.x, c.y, wcs.retract_z_mm),
            end: Point3::new(c.x, c.y, wcs.clearance_z_mm),
            arc_center_xy: None,
            feed_mm_min: 0.0,
        });
    }

    let mut tp = Toolpath {
        operation_id: op_id,
        tool_number: tool.number,
        spindle_rpm: cd.spindle_rpm,
        segments,
        estimated_time_sec: 0.0,
        total_cut_distance_mm: 0.0,
        warnings: Vec::new(),
    };
    tp.compute_metrics();
    tp
}
