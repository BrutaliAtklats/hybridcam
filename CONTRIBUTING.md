# Contributing to HybridCAM

Thanks for your interest in improving **HybridCAM**! Whether you are a woodworker, CNC machinist, or Rust/TypeScript developer, contributions and feedback are welcome.

## Ways to Help
- **Report Bugs & Edge Cases:** Use the [Bug Report template](https://github.com/BrutaliAtklats/hybridcam/issues/new?template=bug_report.yml) and include screenshots or `.hcam` files when possible.
- **Suggest Shop Features:** Request new plywood builders, joinery presets, post-processors, or toolpath strategies via [Feature Requests](https://github.com/BrutaliAtklats/hybridcam/issues/new?template=feature_request.yml).
- **Share Projects & Feeds/Speeds:** Post your builds in [GitHub Discussions](https://github.com/BrutaliAtklats/hybridcam/discussions).
- **Code Contributions:** Submit Pull Requests against `main`.

## Local Development Setup

### Prerequisites
- **Node.js 18+**
- **Rust** (`stable` toolchain)

### Frontend Check & Build
```bash
cd app
npm install
npx tsc --noEmit --noUnusedLocals --noUnusedParameters
npm run build
```

### Rust Workspace Tests
```bash
cargo test --workspace
```

## Pull Request Guidelines
- Keep PRs focused and verify both `npm run build` and `cargo test --workspace` pass cleanly.
- For geometry/CAM changes (dogbones, inlays, toolpaths, safe retracts), include verification checks ensuring no `NaN` vertices or unsafe retracts can occur.
