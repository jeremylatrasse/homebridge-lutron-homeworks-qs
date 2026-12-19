# Changelog

All notable changes to `homebridge-lutron-homeworks-qs` are documented in this file.

## [0.0.19] - 2026-12-19

- **Exempt Status Queries from Command Queue TTL:** `HomeWorksLipClient.sendRaw()` now exempts status queries (`?OUTPUT`, `?DEVICE`, `?TIMECLOCK` / `ttlMs: null`) from the 5-second command timeout, so large installations with >200 outputs/LEDs/timeclocks finish draining their initial `ready` status queries without dropping items.

## [0.0.17] - 2026-12-19

- **Command Queue TTL & HAP Failure Reporting:** `HomeWorksLipClient.sendRaw()` now drops queued commands that cannot be sent within 5 seconds (`ttlMs`) and rejects their promises instead of replaying stale commands after a reconnect; accessory `onSet` handlers now await commands and report `SERVICE_COMMUNICATION_FAILURE` to Apple Home on failure.
- **Per-Processor Stale Accessory Cleanup:** `HomeWorksQsPlatform.discoverDevices()` now tracks `processorKey` per accessory and only unregisters stale cached accessories belonging to processors that loaded successfully.
- **DbXmlInfo.xml Stream & Startup Retry Hardening:** Added `error`, `aborted`, and `close` handlers on HTTP responses/requests in `fetchHomeWorksDatabase()`, and scheduled automatic discovery retries (with exponential backoff up to 60s) when a processor is unreachable at startup.

## [0.0.16] - 2026-12-13

- **Homebridge Verified Readiness:** Added `LICENSE` (Apache-2.0), guarded `HomeWorksLipClient` initialization and `discoverDevices()` against invalid `backupHost` rejections, fixed `accessoryOverrides` `required` array in `config.schema.json`, updated `README.md` installation and configuration docs, and expanded CI testing to Node `22`, `24`, and `26`.

## [0.0.15] - 2026-12-10

- **npm OIDC Provenance & Workflow Alignment:** Added `repository`, `bugs`, and `homepage` metadata to `package.json` for npm OIDC provenance and aligned CI workflow actions to `v7`.

## [0.0.14] - 2026-12-10

- **CI Node 24 Compatibility:** Upgraded `actions/setup-node` in the release workflow for Node 24 runner compatibility.

## [0.0.13] - 2026-12-10

- **CI SHA-256 Git Checkout:** Fixed SHA-256 git checkout in the release workflow and upgraded `actions/checkout`.

## [0.0.12] - 2026-12-09

- **GarageDoor Debounce:** Debounced duplicate `GarageDoorOpener` `TargetDoorState` writes within 1 second to prevent an unintended immediate `STOP` command.

## [0.0.11] - 2026-12-09

- **Info-Level Trigger Logging:** Logged keypad/phantom button triggers and pulsed outputs at `info` level for clearer operational visibility.

## [0.0.10] - 2026-12-09

- **GarageDoor Keypad/Phantom Button Commands:** Added `#DEVICE` keypad/phantom button command support (`actionType: "button"` and `actionDeviceId`) for `GarageDoorOpener` accessories.

## [0.0.9] - 2026-12-09

- **GarageDoor Diagnostics:** Added detailed logging for `GarageDoorOpener` commands and sensor state transitions.

## [0.0.8] - 2026-12-09

- **Custom UI Garage Doors / Gates Section:** Added a dedicated Garage Doors / Gates configuration section to the custom Homebridge UI (`homebridge-ui/public/index.html`).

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
