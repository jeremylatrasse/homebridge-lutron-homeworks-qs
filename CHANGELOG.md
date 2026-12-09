# Changelog

All notable changes to `homebridge-lutron-homeworks-qs` are documented in this file.

## [0.0.7] - 2026-12-09

- **Garage Doors / Gates (`garageDoors`):** Combine separate Open, Close, and optional Stop `CCO_PULSED` outputs + a CCI or Keypad/Phantom LED sensor into a single HomeKit `GarageDoorOpener` accessory (`HomeWorksGarageDoorAccessory`), with tap-to-stop while moving and automatic hiding of the individual source switches.

## [0.0.6] - 2026-12-09

- **Auto-Prefix Room/Area Names (`prefixAreaName`, default `true`):** Automatically prefixes the cleaned Lutron room name to output names (e.g. `303 Master Bath` + `Exhaust Fan` → `Master Bath Exhaust Fan`), eliminating dozens of identical `Exhaust Fan`, `Downlights`, and `Shade 001` names in HomeKit without changing accessory UUIDs.
- **Per-Accessory Overrides (`accessoryOverrides`):** Added optional `customName` and `hidden` overrides per `integrationId` in `config.schema.json`.

## [0.0.5] - 2026-12-09

- **Timeclocks & Schedules Support:** Parse `<Timeclocks>` and `<TimeClockEvents>` from `/DbXmlInfo.xml`, log detected schedules on startup, and expose each Timeclock (`IntegrationID > 0`, configurable via `exposeTimeclocks`) as a HomeKit Switch (`On = Normal`, `Off = Suspend`) with real-time `~TIMECLOCK` / `?TIMECLOCK` / `#TIMECLOCK` LIP sync.

## [0.0.4] - 2026-12-09

- **Silence `MaxListenersExceededWarning`:** Call `this.setMaxListeners(0)` in `HomeWorksLipClient` so systems with 100+ outputs/keypads subscribing to `outputLevel` / `ledState` events do not trigger Node's default 10-listener warning.

## [0.0.3] - 2026-12-09

- **Fix 149-Accessory Limit on Upgrades & Area Filtering:** Unregister stale cached accessories (such as `0.0.1` individual Phantom buttons or excluded areas) **before** registering new accessories so freed bridge slots are immediately available.
- **Clearer Keypad Names & Accessory Count Logging:** Include `areaName` on grouped keypads (so multiple `CSD 001` keypads are distinguishable), log exact selected counts (`outputs`, `keypads`, total accessories), and warn clearly if the selection exceeds 149 accessories.

## [0.0.2] - 2026-12-09

- **Grouped Keypads (`keypadAccessoryMode: "grouped"`):** Defaulted Phantom & physical keypads to 1 HomeKit accessory per keypad (containing Switch services for each button with `ConfiguredName` and live LED sync), reducing 76 Phantom buttons to 9 accessories so the entire system fits under the 149-accessory bridge limit.
- **Multi-Bridge Floor/Room Splitting (`singular: false`):** Enabled multiple `HomeWorksQS` platform instances so users can create separate Child Bridges per floor, room, or Phantom group using `includeAreas` / `excludeAreas`.
- **Two-Processor Failover (`backupHost`) & Deduplication:** Added `backupHost` failover for HTTP `DbXmlInfo.xml` and LIP Telnet connections (e.g. primary `172.16.1.81`, backup `172.16.1.82`) plus Integration ID deduplication across processors.

## [0.0.1] - 2026-12-09

- Initial release for **Lutron HomeWorks QS** processors (`Node.js 26.14` and `Homebridge 2.5.1` compatible, zero runtime dependencies).
- Auto-discovers Areas, Outputs (dimmers, switches, fans, shades, pulsed CCOs), and Keypads (including **Phantom Keypads** and paired LEDs) from `/DbXmlInfo.xml`.
- Full two-way LIP control and real-time event sync over Telnet (port 23).
- Collapsible Homebridge Custom UI (`homebridge-ui/public/index.html`).
