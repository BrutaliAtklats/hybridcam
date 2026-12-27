# Security & Machine Safety Policy

## Reporting Issues
HybridCAM generates CNC G-code and communicates directly with USB serial controllers (GRBL / grblHAL / FluidNC). We take both software security and physical machine safety seriously.

- **Security vulnerabilities or unsafe G-code generation** (e.g., unexpected plunges, missing safe retracts, spindle commands during dry-run): please open a GitHub Security Advisory at https://github.com/BrutaliAtklats/hybridcam/security/advisories/new or file a high-priority issue.

## Shop Safety Reminder
Always preview your toolpaths in **Simulate**, run **Frame Job Boundary (Dry Run · Spindle OFF)** before cutting, verify your Z-zero and clamp clearance, and keep an E-stop within reach when operating CNC machinery.
