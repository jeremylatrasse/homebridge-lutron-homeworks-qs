# homebridge-lutron-homeworks-qs

Homebridge dynamic platform plugin for **Lutron HomeWorks QS** processors using `/DbXmlInfo.xml` auto-discovery and the **Lutron Integration Protocol (LIP)** over TCP/Telnet (port `23`).

## Features
- **Zero-Dependency Auto-Discovery:** Fetches `/DbXmlInfo.xml` directly from your HomeWorks QS processor to discover Areas, Outputs, Keypads, and **Phantom Buttons**.
- **Full Output Support:** Dimmers (`Lightbulb`), non-dim/relay switches (`Switch`), exhaust fans (`Fan`), shades (`WindowCovering`), and pulsed CCOs.
- **Phantom Keypad Buttons:** Exposes Phantom buttons as HomeKit `Switch` tiles with live LED state feedback (`~DEVICE,<id>,<led>,9,<state>`) or automatic momentary reset.
- **Homebridge 2.5.1 & Node 26 Ready:** Zero runtime dependencies, `import type` Homebridge imports, `isHapEnabled()` / `isHapExternalsOnly()` guards, and collapsible Custom UI.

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
