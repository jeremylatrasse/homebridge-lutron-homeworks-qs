# Changelog

All notable changes to `homebridge-lutron-homeworks-qs` are documented in this file.

## [0.0.1] - 2026-12-09

- Initial release for **Lutron HomeWorks QS** processors (`Node.js 26.14` and `Homebridge 2.5.1` compatible, zero runtime dependencies).
- Auto-discovers Areas, Outputs (dimmers, switches, fans, shades, pulsed CCOs), and Keypads (including **Phantom Keypads** and paired LEDs) from `/DbXmlInfo.xml`.
- Full two-way LIP control and real-time event sync over Telnet (port 23).
- Collapsible Homebridge Custom UI (`homebridge-ui/public/index.html`).
