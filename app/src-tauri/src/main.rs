#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod cnc_serial;

use hybridcam_cam::adaptive_2d::{generate_adaptive_2d, generate_adaptive_offset_2d};
use hybridcam_cam::ops_2d::{generate_contour_2d, generate_pocket_2d, ContourSide, TabConfig};
use hybridcam_cam::ops_3d::{
    generate_relief_finish_3d, generate_relief_pencil_3d, generate_relief_spiral_3d,
    generate_relief_steep_shallow_3d,
};
use hybridcam_cam::photovcarve::{generate_photovcarve, PhotoCarvePattern};
use hybridcam_cam::tools::{default_tool_library, CuttingData, FluteStyle, Tool, ToolGeometry};
use hybridcam_cam::vcarve::generate_vcarve;
use hybridcam_cam::{MaterialPreset, Toolpath};
use hybridcam_geom::{Point2, Point3, Polyline2, Rect2, Units, WorkCoordinateSystem, WcsOriginPreset};
use hybridcam_post::{post_process, PostConfig, PostDialect};
use hybridcam_relief::ReliefGrid;
use hybridcam_sim::{CollisionEvent, DexelStock, SimulationReport};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::Emitter;
use uuid::Uuid;

static ALLOW_WINDOW_CLOSE: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn force_close_window_ipc(window: tauri::Window) {
    ALLOW_WINDOW_CLOSE.store(true, Ordering::SeqCst);
    let _ = window.destroy();
}

#[derive(Debug, Clone, Deserialize)]
struct CustomToolSpec {
    name: Option<String>,
    category: String,
    diameter_mm: f64,
    v_angle_deg: Option<f64>,
    rpm: Option<u32>,
    feed_mm_min: Option<f64>,
    plunge_mm_min: Option<f64>,
    stepdown_mm: Option<f64>,
    stepover_fraction: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct ComputeOpRequest {
    strategy: String,
    material: MaterialPreset,
    tool_number: u32,
    custom_tool: Option<CustomToolSpec>,
    rpm_override: Option<u32>,
    feed_override: Option<f64>,
    plunge_override: Option<f64>,
    stepdown_override: Option<f64>,
    stepover_fraction_override: Option<f64>,
    tabs_enabled: Option<bool>,
    tab_count: Option<usize>,
    tab_length_mm: Option<f64>,
    tab_height_mm: Option<f64>,
    contour_side: Option<String>,
    width_mm: f64,
    depth_mm: f64,
    thickness_mm: f64,
    z_zero_top: bool,
    clearance_z_mm: f64,
    relief_w: u32,
    relief_h: u32,
    /// Physical Z heights in mm (row-major) matching the relief preview.
    relief_heights_mm: Vec<f32>,
    /// Normalized 0..1 grayscale values for PhotoVCarve.
    raw_luma: Vec<f32>,
    max_cut_depth_mm: f64,
    stock_to_leave_mm: f64,
    carve_bounds_mm: Option<[f64; 4]>,
    vector_polylines: Option<Vec<Vec<[f64; 2]>>>,
}

#[derive(Debug, Serialize)]
struct ComputeOpResponse {
    toolpath: Toolpath,
}

#[derive(Debug, Deserialize)]
struct SimOpItem {
    toolpath: Toolpath,
    tool_number: u32,
    custom_tool: Option<CustomToolSpec>,
}

#[derive(Debug, Deserialize)]
struct SimulateStackRequest {
    width_mm: f64,
    depth_mm: f64,
    top_z_mm: f32,
    grid_w: u32,
    grid_h: u32,
    operations: Vec<SimOpItem>,
}

fn build_tool_from_custom_spec(number: u32, spec: &CustomToolSpec, material: MaterialPreset) -> Tool {
    let d = spec.diameter_mm.max(0.1);
    let angle = spec.v_angle_deg.unwrap_or_else(|| {
        if let Some(name) = &spec.name {
            for deg in [120.0_f64, 90.0, 60.0, 45.0, 30.0, 20.0, 15.0] {
                if name.contains(&format!("{}°", deg as u32)) {
                    return deg;
                }
            }
        }
        60.0
    });
    let flute_len = (d * 3.5).clamp(12.0, 45.0);
    let geometry = match spec.category.as_str() {
        "Ballnose" => ToolGeometry::Ballnose {
            diameter_mm: d,
            flute_length_mm: flute_len,
            flute_count: 2,
        },
        "Tapered" => ToolGeometry::TaperedBallnose {
            tip_radius_mm: (d * 0.5).max(0.1),
            half_angle_deg: 4.5,
            shank_diameter_mm: 6.35_f64.max(d),
            flute_length_mm: 25.0,
            flute_count: 2,
        },
        "V-Bit" => ToolGeometry::VBit {
            diameter_mm: d.max(3.175),
            included_angle_deg: angle.clamp(10.0, 150.0),
            tip_flat_mm: 0.1,
            flute_length_mm: flute_len,
            flute_count: 2,
        },
        "Engraving" => ToolGeometry::Engraving {
            shank_diameter_mm: 3.175_f64.max(d),
            included_angle_deg: angle.clamp(10.0, 120.0),
            tip_flat_mm: d.clamp(0.05, 1.5),
            flute_length_mm: 16.0,
        },
        "Surfacing" => ToolGeometry::Surfacing {
            diameter_mm: d,
            flute_length_mm: 12.0,
            flute_count: 3,
        },
        "O-Flute" => ToolGeometry::FlatEndmill {
            diameter_mm: d,
            flute_length_mm: flute_len,
            flute_count: 1,
            flute_style: FluteStyle::OFlute,
        },
        _ => ToolGeometry::FlatEndmill {
            diameter_mm: d,
            flute_length_mm: flute_len,
            flute_count: 2,
            flute_style: FluteStyle::Upcut,
        },
    };

    let feed = spec.feed_mm_min.unwrap_or(1800.0).max(50.0);
    let plunge = spec.plunge_mm_min.unwrap_or(feed * 0.35).max(30.0);
    let cd = CuttingData {
        material,
        spindle_rpm: spec.rpm.unwrap_or(18000),
        feed_rate_mm_min: feed,
        plunge_rate_mm_min: plunge,
        ramp_rate_mm_min: ((feed + plunge) * 0.5).max(plunge),
        stepdown_mm: spec.stepdown_mm.unwrap_or((d * 0.5).clamp(0.25, 6.0)),
        stepover_fraction: spec.stepover_fraction.unwrap_or(0.4).clamp(0.02, 0.95),
        adaptive_optimal_load_fraction: 0.25,
        climb_milling: true,
    };

    Tool {
        id: Uuid::new_v4(),
        number,
        name: spec
            .name
            .clone()
            .unwrap_or_else(|| format!("Custom T{} ({:.2} mm)", number, d)),
        geometry,
        overall_length_mm: 50.0,
        holder: Vec::new(),
        presets: vec![cd],
    }
}

fn find_tool_with_overrides(req: &ComputeOpRequest) -> Tool {
    let mut tool = default_tool_library()
        .into_iter()
        .find(|t| t.number == req.tool_number)
        .or_else(|| {
            req.custom_tool
                .as_ref()
                .map(|spec| build_tool_from_custom_spec(req.tool_number, spec, req.material))
        })
        .unwrap_or_else(|| default_tool_library().remove(0));

    for preset in &mut tool.presets {
        if preset.material == req.material {
            if let Some(rpm) = req.rpm_override {
                preset.spindle_rpm = rpm;
            }
            if let Some(feed) = req.feed_override {
                preset.feed_rate_mm_min = feed;
            }
            if let Some(plunge) = req.plunge_override {
                preset.plunge_rate_mm_min = plunge;
                preset.ramp_rate_mm_min = ((preset.feed_rate_mm_min + plunge) * 0.5).max(plunge);
            }
            if let Some(sd) = req.stepdown_override {
                preset.stepdown_mm = sd;
            }
            if let Some(so) = req.stepover_fraction_override {
                preset.stepover_fraction = so;
            }
        }
    }
    tool
}

#[tauri::command]
fn get_default_tools() -> Vec<Tool> {
    default_tool_library()
}

#[tauri::command]
async fn compute_operation_ipc(req: ComputeOpRequest) -> Result<ComputeOpResponse, String> {
    tauri::async_runtime::spawn_blocking(move || compute_operation_sync(req))
        .await
        .map_err(|e| e.to_string())?
}

fn compute_operation_sync(req: ComputeOpRequest) -> Result<ComputeOpResponse, String> {
    let tool = find_tool_with_overrides(&req);
    let top_z = if req.z_zero_top { 0.0 } else { req.thickness_mm };
    let wcs = WorkCoordinateSystem {
        preset: WcsOriginPreset::TopCenter,
        offset_mm: Point3::new(0.0, 0.0, top_z),
        clearance_z_mm: top_z + req.clearance_z_mm,
        retract_z_mm: top_z + 5.0,
        feed_plane_z_mm: top_z + 2.0,
    };

    let stock_bounds = Rect2 {
        min_x: -req.width_mm * 0.5,
        min_y: -req.depth_mm * 0.5,
        max_x: req.width_mm * 0.5,
        max_y: req.depth_mm * 0.5,
    };

    // Vectric-style boundary: only machine inside the placed depth-map picture bounds (clamped to stock)
    let active_bounds = if let Some([bmin_x, bmin_y, bmax_x, bmax_y]) = req.carve_bounds_mm {
        let min_x = bmin_x.max(stock_bounds.min_x);
        let min_y = bmin_y.max(stock_bounds.min_y);
        let max_x = bmax_x.min(stock_bounds.max_x);
        let max_y = bmax_y.min(stock_bounds.max_y);
        if max_x > min_x + 1.0 && max_y > min_y + 1.0 {
            Rect2 { min_x, min_y, max_x, max_y }
        } else {
            stock_bounds
        }
    } else {
        stock_bounds
    };

    let inner_poly = Polyline2 {
        points: vec![
            Point2::new(active_bounds.min_x, active_bounds.min_y),
            Point2::new(active_bounds.max_x, active_bounds.min_y),
            Point2::new(active_bounds.max_x, active_bounds.max_y),
            Point2::new(active_bounds.min_x, active_bounds.max_y),
        ],
        closed: true,
    };

    let full_w = req.relief_w.max(2);
    let full_h = req.relief_h.max(2);
    let full_relief_grid = ReliefGrid {
        width_px: full_w,
        height_px: full_h,
        bounds_mm: stock_bounds,
        heights: req.relief_heights_mm,
    };

    // Preserve full relief detail (up to 1536x1536 Master 6K) instead of downsampling to 320x320.
    // When active_bounds covers the full stock, reuse full_relief_grid directly with zero resampling!
    let is_full_stock = (active_bounds.min_x - stock_bounds.min_x).abs() < 1e-3
        && (active_bounds.min_y - stock_bounds.min_y).abs() < 1e-3
        && (active_bounds.max_x - stock_bounds.max_x).abs() < 1e-3
        && (active_bounds.max_y - stock_bounds.max_y).abs() < 1e-3
        && full_relief_grid.heights.len() == (full_w as usize) * (full_h as usize);

    let relief_grid = if is_full_stock {
        full_relief_grid
    } else {
        let frac_x = (active_bounds.width() / stock_bounds.width().max(1.0)).clamp(0.2, 1.0);
        let frac_y = (active_bounds.height() / stock_bounds.height().max(1.0)).clamp(0.2, 1.0);
        let sub_w = (((full_w as f64) * frac_x).round() as u32).clamp(320, 1536);
        let sub_h = (((full_h as f64) * frac_y).round() as u32).clamp(320, 1536);
        let mut sub_heights = Vec::with_capacity((sub_w * sub_h) as usize);
        for py in 0..sub_h {
            let y = active_bounds.min_y + (py as f64 / (sub_h - 1).max(1) as f64) * active_bounds.height();
            for px in 0..sub_w {
                let x = active_bounds.min_x + (px as f64 / (sub_w - 1).max(1) as f64) * active_bounds.width();
                sub_heights.push(full_relief_grid.sample_mm(x, y));
            }
        }
        ReliefGrid {
            width_px: sub_w,
            height_px: sub_h,
            bounds_mm: active_bounds,
            heights: sub_heights,
        }
    };

    let vector_polys: Vec<Polyline2> = req
        .vector_polylines
        .as_ref()
        .map(|list| {
            list.iter()
                .filter(|pts| pts.len() >= 2)
                .map(|pts| Polyline2 {
                    points: pts.iter().map(|p| Point2::new(p[0], p[1])).collect(),
                    closed: true,
                })
                .collect()
        })
        .unwrap_or_default();

    let target_polys = if vector_polys.is_empty() {
        vec![inner_poly.clone()]
    } else {
        vector_polys
    };

    let op_id = Uuid::new_v4();
    let toolpath = match req.strategy.as_str() {
        "Adaptive2D" => {
            let mut combined = generate_adaptive_2d(
                op_id,
                &target_polys[0],
                req.max_cut_depth_mm,
                req.stock_to_leave_mm,
                &tool,
                req.material,
                &wcs,
            );
            for poly in target_polys.iter().skip(1) {
                let mut extra = generate_adaptive_2d(
                    op_id,
                    poly,
                    req.max_cut_depth_mm,
                    req.stock_to_leave_mm,
                    &tool,
                    req.material,
                    &wcs,
                );
                combined.segments.append(&mut extra.segments);
            }
            combined.compute_metrics();
            combined
        }
        "AdaptiveOffset2D" => {
            let mut combined = generate_adaptive_offset_2d(
                op_id,
                &target_polys[0],
                req.max_cut_depth_mm,
                req.stock_to_leave_mm,
                &tool,
                req.material,
                &wcs,
            );
            for poly in target_polys.iter().skip(1) {
                let mut extra = generate_adaptive_offset_2d(
                    op_id,
                    poly,
                    req.max_cut_depth_mm,
                    req.stock_to_leave_mm,
                    &tool,
                    req.material,
                    &wcs,
                );
                combined.segments.append(&mut extra.segments);
            }
            combined.compute_metrics();
            combined
        }
        "SteepShallow3D" => generate_relief_steep_shallow_3d(
            op_id,
            &relief_grid,
            req.stock_to_leave_mm,
            &tool,
            req.material,
            &wcs,
        ),
        "Spiral3D" => generate_relief_spiral_3d(
            op_id,
            &relief_grid,
            req.stock_to_leave_mm,
            &tool,
            req.material,
            &wcs,
        ),
        "Pencil3D" => generate_relief_pencil_3d(
            op_id,
            &relief_grid,
            req.stock_to_leave_mm,
            &tool,
            req.material,
            &wcs,
        ),
        "Pocket2D" => {
            let mut combined = generate_pocket_2d(op_id, &target_polys[0], req.max_cut_depth_mm, &tool, req.material, &wcs);
            for poly in target_polys.iter().skip(1) {
                let mut extra = generate_pocket_2d(op_id, poly, req.max_cut_depth_mm, &tool, req.material, &wcs);
                combined.segments.append(&mut extra.segments);
            }
            combined.compute_metrics();
            combined
        }
        "Contour2D" => {
            let side = match req.contour_side.as_deref() {
                Some("Inside") | Some("inside") => ContourSide::Inside,
                Some("OnLine") | Some("onLine") | Some("online") => ContourSide::OnLine,
                _ => ContourSide::Outside,
            };
            let tab_cfg = if req.tabs_enabled.unwrap_or(false) {
                let count = req.tab_count.unwrap_or(4);
                if count > 0 {
                    Some(TabConfig {
                        count,
                        length_mm: req.tab_length_mm.unwrap_or(6.0).max(1.5),
                        height_mm: req.tab_height_mm.unwrap_or(2.5).max(0.4),
                    })
                } else {
                    None
                }
            } else {
                None
            };
            generate_contour_2d(
                op_id,
                &target_polys,
                side,
                req.max_cut_depth_mm,
                tab_cfg,
                &tool,
                req.material,
                &wcs,
            )
        }
        "VCarve" => {
            let (v_tp, _) = generate_vcarve(
                op_id,
                &target_polys,
                Some(req.max_cut_depth_mm),
                Some(&relief_grid),
                &tool,
                None,
                req.material,
                &wcs,
            );
            v_tp
        }
        "PhotoVCarve" => {
            let luma = if req.raw_luma.len() == (req.relief_w * req.relief_h) as usize {
                req.raw_luma
            } else {
                vec![0.5; (req.relief_w * req.relief_h) as usize]
            };
            generate_photovcarve(
                op_id,
                req.relief_w,
                req.relief_h,
                &luma,
                active_bounds,
                req.max_cut_depth_mm.min(4.0),
                1.2,
                45.0,
                PhotoCarvePattern::AngledLines,
                &tool,
                req.material,
                &wcs,
            )
        }
        "ReliefRough3D" => generate_relief_finish_3d(
            op_id,
            &relief_grid,
            req.stock_to_leave_mm.max(0.5),
            None,
            &tool,
            req.material,
            &wcs,
        ),
        _ => generate_relief_finish_3d(
            op_id,
            &relief_grid,
            0.0,
            None,
            &tool,
            req.material,
            &wcs,
        ),
    };

    Ok(ComputeOpResponse { toolpath })
}

#[tauri::command]
async fn simulate_stack_ipc(req: SimulateStackRequest) -> Result<SimulationReport, String> {
    tauri::async_runtime::spawn_blocking(move || simulate_stack_sync(req))
        .await
        .map_err(|e| e.to_string())?
}

fn simulate_stack_sync(req: SimulateStackRequest) -> Result<SimulationReport, String> {
    let bounds = Rect2 {
        min_x: -req.width_mm * 0.5,
        min_y: -req.depth_mm * 0.5,
        max_x: req.width_mm * 0.5,
        max_y: req.depth_mm * 0.5,
    };
    let mut stock = DexelStock::new(bounds, req.grid_w.max(16), req.grid_h.max(16), req.top_z_mm);
    let lib = default_tool_library();
    let mut all_collisions: Vec<CollisionEvent> = Vec::new();
    let mut total_time_sec = 0.0;

    for item in &req.operations {
        let custom_built = item
            .custom_tool
            .as_ref()
            .map(|spec| build_tool_from_custom_spec(item.tool_number, spec, MaterialPreset::Hardwood));
        let tool_ref: &Tool = if let Some(found) = lib.iter().find(|t| t.number == item.tool_number) {
            found
        } else if let Some(ref c) = custom_built {
            c
        } else {
            &lib[0]
        };
        let mut cols = stock.simulate_toolpath(&item.toolpath, tool_ref);
        all_collisions.append(&mut cols);
        total_time_sec += item.toolpath.estimated_time_sec;
    }

    Ok(SimulationReport {
        width_px: stock.width_px,
        height_px: stock.height_px,
        stock_heights_mm: stock.heights,
        collisions: all_collisions,
        total_time_sec,
    })
}

#[tauri::command]
async fn export_gcode_text(
    toolpaths: Vec<Toolpath>,
    dialect: PostDialect,
    program_name: String,
    safe_z_mm: Option<f64>,
    emit_m6: Option<bool>,
    units: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let parsed_units = match units.as_deref() {
            Some("in") | Some("inch") | Some("Inches") | Some("IN") => Units::Inches,
            _ => Units::Millimeters,
        };
        let mut config = PostConfig {
            dialect,
            units: parsed_units,
            program_name,
            ..PostConfig::default()
        };
        if let Some(sz) = safe_z_mm {
            config.safe_z_mm = sz;
        }
        if let Some(m6) = emit_m6 {
            config.emit_tool_change_m6 = m6;
        }
        post_process(&toolpaths, &config)
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn save_file_dialog_ipc(
    default_name: String,
    filter_name: String,
    extension: String,
    bytes: Vec<u8>,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dialog = rfd::FileDialog::new()
            .set_file_name(&default_name)
            .add_filter(&filter_name, &[extension.as_str()]);
        if let Some(path) = dialog.save_file() {
            std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
            Ok(Some(path.to_string_lossy().to_string()))
        } else {
            Ok(None)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Debug, Serialize)]
struct DepthMap16Result {
    width: u32,
    height: u32,
    data: Vec<f32>,
}

#[tauri::command]
fn import_depth_map_bytes_ipc(bytes: Vec<u8>) -> Result<DepthMap16Result, String> {
    let img = image::load_from_memory(&bytes).map_err(|e| e.to_string())?;
    let luma32 = img.to_luma32f();
    let (w, h) = luma32.dimensions();
    let mut data: Vec<f32> = luma32.into_raw();

    // Normalize EXR / 32-bit float TIFFs that have values outside 0..1
    let mut min_v = f32::INFINITY;
    let mut max_v = f32::NEG_INFINITY;
    for &v in &data {
        if v.is_finite() {
            if v < min_v {
                min_v = v;
            }
            if v > max_v {
                max_v = v;
            }
        }
    }
    if min_v < 0.0 || max_v > 1.0 {
        let span = (max_v - min_v).max(1e-6);
        for v in &mut data {
            *v = ((*v - min_v) / span).clamp(0.0, 1.0);
        }
    }

    Ok(DepthMap16Result {
        width: w,
        height: h,
        data,
    })
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_default_tools,
            compute_operation_ipc,
            simulate_stack_ipc,
            export_gcode_text,
            import_depth_map_bytes_ipc,
            save_file_dialog_ipc,
            cnc_serial::list_serial_ports_ipc,
            cnc_serial::connect_serial_ipc,
            cnc_serial::disconnect_serial_ipc,
            cnc_serial::send_serial_line_ipc,
            cnc_serial::send_realtime_byte_ipc,
            cnc_serial::start_gcode_stream_ipc,
            cnc_serial::stop_gcode_stream_ipc,
            cnc_serial::get_cnc_status_ipc,
            force_close_window_ipc
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if !ALLOW_WINDOW_CLOSE.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let _ = window.emit("hybridcam://close-requested", ());
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running HybridCAM Tauri application");
}
