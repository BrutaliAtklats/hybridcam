# Security & CNC Safety Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `0.2.x` | Yes       |
| `< 0.2` | No        |

## Reporting a Vulnerability or Critical CNC Safety Bug

If you discover a security vulnerability (for example in file parsing, SVG/DXF/STL/3MF import, or desktop IPC) **or a G-code safety bug** (such as an unsafe plunge, missing retract, or spindle/rapid collision), please report it responsibly:

- **Email:** `eamolins@gmail.com`
- **GitHub Issues (non-sensitive bugs):** Open a [Bug Report](https://github.com/BrutaliAtklats/hybridcam/issues/new?template=bug_report.yml) with steps to reproduce and your machine/controller details.

Please do not publicly disclose exploitable security vulnerabilities until a fix has been released.

> **Workshop Safety Reminder:** Always inspect and dry-run generated G-code (air-cut above stock) before cutting on physical CNC machinery.
