## Summary

Describe the feature, fix, or improvement in this pull request.

## Area Affected

- [ ] Design (2D Sketch / 3D Parametric CAD)
- [ ] Woodworking Suite (Plywood / Inlay / Wizards)
- [ ] 3D Relief & Sculpting
- [ ] CAM Toolpaths & Post-Processors
- [ ] 3D Dexel Simulation
- [ ] Run CNC (GRBL / USB Control)
- [ ] Docs / Website / Build & CI

## Verification Checklist

- [ ] `npx tsc --noEmit --noUnusedLocals --noUnusedParameters` passes in `app/`
- [ ] `npm run build` succeeds in `app/`
- [ ] `cargo test --workspace --exclude hybridcam-desktop` passes
- [ ] If toolpath or G-code generation changed, verified safe rapids, retracts, and cut depths in Simulation
