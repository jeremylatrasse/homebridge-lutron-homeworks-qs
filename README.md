# homebridge-lutron-homeworks-qs

Homebridge dynamic platform plugin for **Lutron HomeWorks QS** processors using `/DbXmlInfo.xml` auto-discovery and the **Lutron Integration Protocol (LIP)** over TCP/Telnet (port `23`).

## Installation

Install via the **Homebridge UI** (search for `homebridge-lutron-homeworks-qs` in the Plugins tab) or globally using npm:

```bash
npm install -g homebridge-lutron-homeworks-qs
```

## Features
- **Zero-Dependency Auto-Discovery:** Fetches `/DbXmlInfo.xml` directly from your HomeWorks QS processor to discover Areas, Outputs, Keypads, and **Phantom Buttons**.
- **Full Output Support:** Dimmers (`Lightbulb`), non-dim/relay switches (`Switch`), exhaust fans (`Fan`), shades (`WindowCovering`), and pulsed CCOs.
- **Phantom Keypad Buttons:** Exposes Phantom buttons as HomeKit `Switch` tiles with live LED state feedback (`~DEVICE,<id>,<led>,9,<state>`) or automatic momentary reset.
- **Homebridge 2.5.1 & Node 26 Ready:** Zero runtime dependencies, `import type` Homebridge imports, `isHapEnabled()` / `isHapExternalsOnly()` guards, and collapsible Custom UI.

## Configuration Options

Each entry in `processors` supports the following options (all configurable through the Homebridge Custom UI):

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `host` | `string` | *(required)* | Primary HomeWorks QS processor IP address or hostname. |
| `backupHost` | `string` | — | Optional secondary/failover processor IP or hostname used for `/DbXmlInfo.xml` and LIP Telnet failover. |
| `port` | `integer` | `23` | LIP Telnet port. |
| `httpPort` | `integer` | `80` | HTTP port used to fetch `/DbXmlInfo.xml`. |
| `username` / `password` | `string` | `"lutron"` | Integration credentials configured on the HomeWorks QS processor. |
| `exposeOutputs` | `boolean` | `true` | Expose lights, shades, fans, and switches. |
| `exposePhantomButtons` | `boolean` | `true` | Expose Phantom keypad buttons. |
| `exposePhysicalKeypads` | `boolean` | `false` | Expose physical wall keypad buttons. |
| `exposeTimeclocks` | `boolean` | `true` | Expose HomeWorks QS timeclocks/schedules as Switches (`On` = Normal, `Off` = Suspend). |
| `prefixAreaName` | `boolean` | `true` | Automatically prefix the cleaned Lutron room/area name to output names (e.g. `Master Bath Exhaust Fan`). |
| `keypadAccessoryMode` | `string` | `"grouped"` | `"grouped"` creates 1 HomeKit accessory per keypad with service switches per button (recommended for the 149-accessory limit); `"individual"` creates 1 accessory per button. |
| `includeAreas` / `excludeAreas` | `string[]` | `[]` | Optional area/room name filters to split processors across multiple Homebridge bridges or omit specific rooms. |
| `accessoryOverrides` | `object[]` | `[]` | Per-`integrationId` overrides with `customName` and `hidden` (`boolean`) to rename or hide specific accessories. |
| `garageDoors` | `object[]` | `[]` | Combine separate Open, Close, and optional Stop outputs (or `#DEVICE` keypad/phantom buttons) plus an optional LED or CCI sensor into a single HomeKit `GarageDoorOpener` accessory. |

## Example `config.json`

```json
{
  "platforms": [
    {
      "platform": "HomeWorksQS",
      "name": "HomeWorks QS",
      "processors": [
        {
          "name": "Main Processor",
          "host": "172.16.1.81",
          "port": 23,
          "httpPort": 80,
          "username": "lutron",
          "password": "lutron",
          "exposeOutputs": true,
          "exposePhantomButtons": true,
          "exposePhysicalKeypads": false
        }
      ]
    }
  ]
}
```
