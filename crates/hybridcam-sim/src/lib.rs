//! 3-axis Dexel Stock Simulator, gouge detection, and rapid-in-stock collision checking.

use hybridcam_cam::tools::{Tool, ToolGeometry};
use hybridcam_cam::{MotionKind, Toolpath};
use hybridcam_geom::Rect2;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CollisionEvent {
    pub segment_index: usize,
    pub kind: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulationReport {
    pub width_px: u32,
    pub height_px: u32,
    pub stock_heights_mm: Vec<f32>,
    pub collisions: Vec<CollisionEvent>,
    pub total_time_sec: f64,
}

/// 3-axis heightfield dexel stock model.
pub struct DexelStock {
    pub width_px: u32,
    pub height_px: u32,
    pub bounds_mm: Rect2,
    pub heights: Vec<f32>,
}

impl DexelStock {
    pub fn new(bounds_mm: Rect2, width_px: u32, height_px: u32, initial_top_z_mm: f32) -> Self {
        Self {
            width_px,
            height_px,
            bounds_mm,
            heights: vec![initial_top_z_mm; (width_px as usize) * (height_px as usize)],
        }
    }

    fn effective_sim_radius_mm(&self, tool: &Tool, pixel_pitch: f64) -> f64 {
        (tool.geometry.cutting_diameter_mm() * 0.5).max(pixel_pitch * 0.9)
    }

    fn tool_profile_z(&self, tool: &Tool, radial_dist_mm: f64, pixel_pitch: f64) -> Option<f64> {
        let r = self.effective_sim_radius_mm(tool, pixel_pitch);
        if radial_dist_mm > r {
            return None;
        }
        let d_eff = (radial_dist_mm - pixel_pitch * 0.45).max(0.0);
        let dz = match tool.geometry {
            ToolGeometry::FlatEndmill { .. } | ToolGeometry::Surfacing { .. } => 0.0,
            ToolGeometry::Ballnose { .. } | ToolGeometry::TaperedBallnose { .. } => {
                r - (r * r - d_eff * d_eff).max(0.0).sqrt()
            }
            ToolGeometry::VBit { included_angle_deg, .. }
            | ToolGeometry::Engraving { included_angle_deg, .. } => {
                let half = (included_angle_deg * 0.5).to_radians();
                d_eff / half.tan().max(0.05)
            }
            _ => 0.0,
        };
        Some(dz)
    }

    /// Build a fast 257-entry radial Z-offset lookup table indexed by `(rad_sq / r_sq * 256.0)`
    /// to eliminate per-pixel `sqrt()`, `tan()`, and `match` branches in the hot simulation loop.
    fn build_profile_dz_lut(&self, tool: &Tool, pixel_pitch: f64) -> [f32; 257] {
        let mut lut = [0.0_f32; 257];
        let r = self.effective_sim_radius_mm(tool, pixel_pitch);
        for (i, slot) in lut.iter_mut().enumerate() {
            let frac_sq = (i as f64) / 256.0;
            let radial_dist = r * frac_sq.sqrt();
            *slot = self.tool_profile_z(tool, radial_dist, pixel_pitch).unwrap_or(0.0) as f32;
        }
        lut
    }

    /// Simulate a `Toolpath` against this dexel stock, checking for rapid-in-stock collisions
    /// and updating remaining stock heights.
    pub fn simulate_toolpath(&mut self, toolpath: &Toolpath, tool: &Tool) -> Vec<CollisionEvent> {
        let mut collisions = Vec::new();
        if self.width_px == 0 || self.height_px == 0 {
            return collisions;
        }
        let bw = self.bounds_mm.width().max(1e-9);
        let bh = self.bounds_mm.height().max(1e-9);
        let inv_w_idx = 1.0 / (self.width_px - 1).max(1) as f64;
        let inv_h_idx = 1.0 / (self.height_px - 1).max(1) as f64;
        let dx_mm = bw * inv_w_idx;
        let dy_mm = bh * inv_h_idx;
        let pixel_pitch = dx_mm.max(dy_mm);
        let r = self.effective_sim_radius_mm(tool, pixel_pitch);
        let r_sq = r * r;
        let inv_r_sq_256 = if r_sq > 1e-12 { 256.0 / r_sq } else { 0.0 };
        let dz_lut = self.build_profile_dz_lut(tool, pixel_pitch);

        let w_usize = self.width_px as usize;
        let max_w_f = (self.width_px - 1) as f64;
        let max_h_f = (self.height_px - 1) as f64;
        let scale_x = max_w_f / bw;
        let scale_y = max_h_f / bh;
        let min_bx = self.bounds_mm.min_x;
        let min_by = self.bounds_mm.min_y;
        let initial_max_z = self
            .heights
            .iter()
            .copied()
            .fold(f32::NEG_INFINITY, f32::max);

        for (seg_idx, seg) in toolpath.segments.iter().enumerate() {
            // Fast Z rejection: if the entire segment stays strictly above the highest stock point, skip!
            let seg_min_z = seg.start.z.min(seg.end.z) as f32;
            if seg_min_z >= initial_max_z {
                continue;
            }

            let dist = seg.start.dist(seg.end);
            let step_mm = (r * 0.45).clamp(0.2, 0.5);
            let steps = (dist / step_mm).ceil().max(1.0) as usize;
            let inv_steps = 1.0 / (steps as f64);
            let is_rapid = seg.kind == MotionKind::Rapid;
            let mut reported_rapid_seg = false;

            for s in 0..=steps {
                let t = (s as f64) * inv_steps;
                let tx = seg.start.x + (seg.end.x - seg.start.x) * t;
                let ty = seg.start.y + (seg.end.y - seg.start.y) * t;
                let tz = (seg.start.z + (seg.end.z - seg.start.z) * t) as f32;
                if tz >= initial_max_z {
                    continue;
                }

                let min_px = (((tx - r - min_bx) * scale_x).floor().max(0.0)) as u32;
                let max_px = (((tx + r - min_bx) * scale_x).ceil().min(max_w_f)) as u32;
                let min_py = (((ty - r - min_by) * scale_y).floor().max(0.0)) as u32;
                let max_py = (((ty + r - min_by) * scale_y).ceil().min(max_h_f)) as u32;
                if min_px > max_px || min_py > max_py {
                    continue;
                }

                for py in min_py..=max_py {
                    let y = min_by + (py as f64) * dy_mm;
                    let dy2 = (y - ty) * (y - ty);
                    if dy2 > r_sq {
                        continue;
                    }
                    let row_offset = (py as usize) * w_usize;
                    let mut x = min_bx + (min_px as f64) * dx_mm;
                    for px in min_px..=max_px {
                        let dx = x - tx;
                        x += dx_mm;
                        let rad_sq = dx * dx + dy2;
                        if rad_sq <= r_sq {
                            let lut_idx = ((rad_sq * inv_r_sq_256) as usize).min(256);
                            let cut_z = tz + dz_lut[lut_idx];
                            let idx = row_offset + (px as usize);
                            if cut_z < self.heights[idx] {
                                if is_rapid {
                                    if !reported_rapid_seg {
                                        collisions.push(CollisionEvent {
                                            segment_index: seg_idx,
                                            kind: "RAPID_IN_STOCK".into(),
                                            message: format!(
                                                "Rapid move hit stock at ({:.2}, {:.2}, {:.2})",
                                                tx, ty, tz
                                            ),
                                        });
                                        reported_rapid_seg = true;
                                    }
                                } else {
                                    self.heights[idx] = cut_z;
                                }
                            }
                        }
                    }
                }
            }
        }
        collisions
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use hybridcam_cam::tools::default_tool_library;
    use hybridcam_cam::MotionSegment;
    use hybridcam_geom::Point3;
    use uuid::Uuid;

    #[test]
    fn test_dexel_carving_and_rapid_collision() {
        let bounds = Rect2 {
            min_x: -50.0,
            min_y: -50.0,
            max_x: 50.0,
            max_y: 50.0,
        };
        let mut stock = DexelStock::new(bounds, 101, 101, 0.0);
        let tool = &default_tool_library()[0];
        let tp = Toolpath {
            operation_id: Uuid::new_v4(),
            tool_number: tool.number,
            spindle_rpm: 18000,
            segments: vec![
                MotionSegment {
                    kind: MotionKind::Rapid,
                    start: Point3::new(-20.0, 0.0, 10.0),
                    end: Point3::new(0.0, 0.0, 5.0),
                    arc_center_xy: None,
                    feed_mm_min: 0.0,
                },
                MotionSegment {
                    kind: MotionKind::Linear,
                    start: Point3::new(0.0, 0.0, -3.0),
                    end: Point3::new(20.0, 0.0, -3.0),
                    arc_center_xy: None,
                    feed_mm_min: 1800.0,
                },
                MotionSegment {
                    kind: MotionKind::Rapid,
                    start: Point3::new(-20.0, 20.0, -2.0),
                    end: Point3::new(20.0, 20.0, -2.0),
                    arc_center_xy: None,
                    feed_mm_min: 0.0,
                },
            ],
            estimated_time_sec: 1.0,
            total_cut_distance_mm: 20.0,
            warnings: vec![],
        };
        let cols = stock.simulate_toolpath(&tp, tool);
        assert_eq!(cols.len(), 1);
        assert_eq!(cols[0].kind, "RAPID_IN_STOCK");
        assert!((stock.heights[50 * 101 + 55] - (-3.0)).abs() < 0.05);
    }
}
