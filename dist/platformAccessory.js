"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HomeWorksGarageDoorAccessory = exports.HomeWorksTimeclockAccessory = exports.HomeWorksKeypadGroupedAccessory = exports.HomeWorksButtonAccessory = exports.HomeWorksOutputAccessory = void 0;
exports.sanitizeHomeKitName = sanitizeHomeKitName;
const settings_1 = require("./settings");
async function sendOrFail(platform, label, action) {
    try {
        await action;
    }
    catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        platform.log.warn(`[${label}] Command failed: ${msg}`);
        throw new platform.api.hap.HapStatusError(platform.api.hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    }
}
function sanitizeHomeKitName(rawName, fallback = 'HomeWorks Control') {
    if (typeof rawName !== 'string') {
        return fallback;
    }
    const cleaned = rawName
        .replace(/\+/g, ' and ')
        .replace(/[()[\]{}/\\:]/g, ' ')
        .replace(/[^a-zA-Z0-9 '-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^[^a-zA-Z0-9]+/, '')
        .replace(/[^a-zA-Z0-9]+$/, '');
    return cleaned.length > 0 ? cleaned.slice(0, 64) : fallback;
}
/**
 * Exposes a HomeWorks QS Output (dimmer, switch, fan, shade, or pulsed CCO) as a HomeKit accessory.
 */
class HomeWorksOutputAccessory {
    platform;
    accessory;
    client;
    output;
    service;
    targetLevel = 0;
    constructor(platform, accessory, client, output) {
        this.platform = platform;
        this.accessory = accessory;
        this.client = client;
        this.output = output;
        const { Service, Characteristic } = this.platform;
        const displayName = sanitizeHomeKitName(this.accessory.displayName || output.name, `Output ${output.integrationId}`);
        this.targetLevel = this.client.outputLevels.get(output.integrationId) ?? 0;
        const infoService = this.accessory.getService(Service.AccessoryInformation);
        infoService
            .setCharacteristic(Characteristic.Name, displayName)
            .setCharacteristic(Characteristic.Manufacturer, 'Lutron')
            .setCharacteristic(Characteristic.Model, `HomeWorks QS (${output.outputType})`)
            .setCharacteristic(Characteristic.SerialNumber, `HWQS-OUT-${output.integrationId}`)
            .setCharacteristic(Characteristic.FirmwareRevision, settings_1.PLUGIN_VERSION);
        if (output.category === 'shade') {
            this.service =
                this.accessory.getService(Service.WindowCovering) ||
                    this.accessory.addService(Service.WindowCovering, displayName);
            this.configureShade(displayName);
        }
        else if (output.category === 'fan') {
            this.service =
                this.accessory.getService(Service.Fan) ||
                    this.accessory.addService(Service.Fan, displayName);
            this.configureFan(displayName);
        }
        else if (output.category === 'dimmer') {
            this.service =
                this.accessory.getService(Service.Lightbulb) ||
                    this.accessory.addService(Service.Lightbulb, displayName);
            this.configureDimmer(displayName);
        }
        else {
            this.service =
                this.accessory.getService(Service.Switch) ||
                    this.accessory.addService(Service.Switch, displayName);
            this.configureSwitch(displayName, output.category === 'pulsed');
        }
        this.client.on('outputLevel', (id, level) => {
            if (id !== this.output.integrationId) {
                return;
            }
            this.targetLevel = level;
            this.pushLevelUpdate(level);
        });
    }
    setDisplayNames(svc, name) {
        const { Characteristic } = this.platform;
        svc.displayName = name;
        svc.setCharacteristic(Characteristic.Name, name);
        if (!svc.testCharacteristic(Characteristic.ConfiguredName)) {
            svc.addOptionalCharacteristic(Characteristic.ConfiguredName);
        }
        svc.setCharacteristic(Characteristic.ConfiguredName, name);
    }
    configureDimmer(displayName) {
        const { Characteristic } = this.platform;
        this.setDisplayNames(this.service, displayName);
        this.service
            .getCharacteristic(Characteristic.On)
            .onGet(() => (this.client.outputLevels.get(this.output.integrationId) ?? 0) > 0)
            .onSet(async (value) => {
            const on = Boolean(value);
            const current = this.client.outputLevels.get(this.output.integrationId) ?? 0;
            const next = on ? (current > 0 ? current : (this.targetLevel > 0 ? this.targetLevel : 100)) : 0;
            await sendOrFail(this.platform, displayName, this.client.setOutputLevel(this.output.integrationId, next));
        });
        this.service
            .getCharacteristic(Characteristic.Brightness)
            .onGet(() => Math.round(this.client.outputLevels.get(this.output.integrationId) ?? 0))
            .onSet(async (value) => {
            const level = Math.min(100, Math.max(0, Math.round(Number(value))));
            await sendOrFail(this.platform, displayName, this.client.setOutputLevel(this.output.integrationId, level));
            if (level > 0) {
                this.targetLevel = level;
            }
        });
    }
    configureSwitch(displayName, isPulsed) {
        const { Characteristic } = this.platform;
        this.setDisplayNames(this.service, displayName);
        this.service
            .getCharacteristic(Characteristic.On)
            .onGet(() => (this.client.outputLevels.get(this.output.integrationId) ?? 0) > 0)
            .onSet(async (value) => {
            const on = Boolean(value);
            if (isPulsed) {
                if (on) {
                    this.platform.log.info(`[Output "${displayName}"] Pulsing #OUTPUT,${this.output.integrationId},1,100`);
                    await sendOrFail(this.platform, displayName, this.client.setOutputLevel(this.output.integrationId, 100));
                    const resetTimer = setTimeout(() => {
                        this.service.updateCharacteristic(Characteristic.On, false);
                    }, 500);
                    resetTimer.unref();
                }
                return;
            }
            await sendOrFail(this.platform, displayName, this.client.setOutputLevel(this.output.integrationId, on ? 100 : 0));
        });
    }
    configureFan(displayName) {
        const { Characteristic } = this.platform;
        this.setDisplayNames(this.service, displayName);
        this.service
            .getCharacteristic(Characteristic.On)
            .onGet(() => (this.client.outputLevels.get(this.output.integrationId) ?? 0) > 0)
            .onSet(async (value) => {
            const on = Boolean(value);
            const current = this.client.outputLevels.get(this.output.integrationId) ?? 0;
            await sendOrFail(this.platform, displayName, this.client.setOutputLevel(this.output.integrationId, on ? (current > 0 ? current : 100) : 0));
        });
        this.service
            .getCharacteristic(Characteristic.RotationSpeed)
            .onGet(() => Math.round(this.client.outputLevels.get(this.output.integrationId) ?? 0))
            .onSet(async (value) => {
            const speed = Math.min(100, Math.max(0, Math.round(Number(value))));
            await sendOrFail(this.platform, displayName, this.client.setOutputLevel(this.output.integrationId, speed));
        });
    }
    configureShade(displayName) {
        const { Characteristic } = this.platform;
        this.setDisplayNames(this.service, displayName);
        this.service
            .getCharacteristic(Characteristic.CurrentPosition)
            .onGet(() => Math.round(this.client.outputLevels.get(this.output.integrationId) ?? 0));
        this.service
            .getCharacteristic(Characteristic.TargetPosition)
            .onGet(() => Math.round(this.targetLevel))
            .onSet(async (value) => {
            const pos = Math.min(100, Math.max(0, Math.round(Number(value))));
            await sendOrFail(this.platform, displayName, this.client.setOutputLevel(this.output.integrationId, pos));
            this.targetLevel = pos;
        });
        this.service
            .getCharacteristic(Characteristic.PositionState)
            .onGet(() => Characteristic.PositionState.STOPPED);
    }
    pushLevelUpdate(level) {
        const { Characteristic } = this.platform;
        const rounded = Math.round(level);
        if (this.output.category === 'shade') {
            this.service.updateCharacteristic(Characteristic.CurrentPosition, rounded);
            this.service.updateCharacteristic(Characteristic.TargetPosition, rounded);
            this.service.updateCharacteristic(Characteristic.PositionState, Characteristic.PositionState.STOPPED);
        }
        else if (this.output.category === 'fan') {
            this.service.updateCharacteristic(Characteristic.On, rounded > 0);
            this.service.updateCharacteristic(Characteristic.RotationSpeed, rounded);
        }
        else if (this.output.category === 'dimmer') {
            this.service.updateCharacteristic(Characteristic.On, rounded > 0);
            this.service.updateCharacteristic(Characteristic.Brightness, rounded);
        }
        else {
            this.service.updateCharacteristic(Characteristic.On, rounded > 0);
        }
    }
}
exports.HomeWorksOutputAccessory = HomeWorksOutputAccessory;
/**
 * Exposes a HomeWorks QS Phantom (or physical) Keypad button as a HomeKit Switch tile.
 * Pressing ON triggers LIP `#DEVICE,<id>,<btn>,3` + `#DEVICE,<id>,<btn>,4`.
 * When an LED component is paired, `On` reflects live LED state; otherwise it auto-resets to OFF.
 */
class HomeWorksButtonAccessory {
    platform;
    accessory;
    client;
    device;
    button;
    service;
    constructor(platform, accessory, client, device, button) {
        this.platform = platform;
        this.accessory = accessory;
        this.client = client;
        this.device = device;
        this.button = button;
        const { Service, Characteristic } = this.platform;
        const displayName = sanitizeHomeKitName(button.displayName, `${device.name} Button ${button.componentNumber}`);
        const infoService = this.accessory.getService(Service.AccessoryInformation);
        infoService
            .setCharacteristic(Characteristic.Name, displayName)
            .setCharacteristic(Characteristic.Manufacturer, 'Lutron')
            .setCharacteristic(Characteristic.Model, device.isPhantom ? 'HomeWorks QS Phantom Button' : `HomeWorks QS (${device.deviceType})`)
            .setCharacteristic(Characteristic.SerialNumber, `HWQS-DEV-${device.integrationId}-BTN-${button.componentNumber}`)
            .setCharacteristic(Characteristic.FirmwareRevision, settings_1.PLUGIN_VERSION);
        this.service =
            this.accessory.getService(Service.Switch) ||
                this.accessory.addService(Service.Switch, displayName);
        this.service.displayName = displayName;
        this.service.setCharacteristic(Characteristic.Name, displayName);
        if (!this.service.testCharacteristic(Characteristic.ConfiguredName)) {
            this.service.addOptionalCharacteristic(Characteristic.ConfiguredName);
        }
        this.service.setCharacteristic(Characteristic.ConfiguredName, displayName);
        const ledComp = button.ledComponentNumber;
        this.service
            .getCharacteristic(Characteristic.On)
            .onGet(() => {
            if (ledComp !== undefined) {
                return (this.client.ledStates.get(`${this.device.integrationId}:${ledComp}`) ?? 0) > 0;
            }
            return false;
        })
            .onSet(async (value) => {
            const on = Boolean(value);
            if (on || ledComp !== undefined) {
                this.platform.log.info(`[Button "${displayName}"] Triggering #DEVICE,${this.device.integrationId},${this.button.componentNumber},3`);
                await sendOrFail(this.platform, displayName, this.client.triggerButton(this.device.integrationId, this.button.componentNumber));
            }
            if (ledComp === undefined) {
                const timer = setTimeout(() => {
                    this.service.updateCharacteristic(Characteristic.On, false);
                }, 350);
                timer.unref();
            }
        });
        if (ledComp !== undefined) {
            this.client.on('ledState', (deviceId, component, state) => {
                if (deviceId === this.device.integrationId && component === ledComp) {
                    this.service.updateCharacteristic(Characteristic.On, state > 0);
                }
            });
        }
    }
}
exports.HomeWorksButtonAccessory = HomeWorksButtonAccessory;
/**
 * Exposes an entire HomeWorks QS Keypad (e.g. a Phantom Keypad) as 1 unified HomeKit accessory
 * containing one Switch service per button (with ConfiguredName + live LED feedback).
 * Greatly reduces accessory count on a Child Bridge (e.g. 76 Phantom buttons -> 9 accessories).
 */
class HomeWorksKeypadGroupedAccessory {
    platform;
    accessory;
    client;
    device;
    buttonServices = new Map();
    constructor(platform, accessory, client, device) {
        this.platform = platform;
        this.accessory = accessory;
        this.client = client;
        this.device = device;
        const { Service, Characteristic } = this.platform;
        const keypadName = sanitizeHomeKitName(device.areaName && device.isPhantom ? `${device.areaName} ${device.name}` : device.name, `Keypad ${device.integrationId}`);
        const infoService = this.accessory.getService(Service.AccessoryInformation);
        infoService
            .setCharacteristic(Characteristic.Name, keypadName)
            .setCharacteristic(Characteristic.Manufacturer, 'Lutron')
            .setCharacteristic(Characteristic.Model, device.isPhantom ? 'HomeWorks QS Phantom Keypad' : `HomeWorks QS (${device.deviceType})`)
            .setCharacteristic(Characteristic.SerialNumber, `HWQS-DEV-${device.integrationId}`)
            .setCharacteristic(Characteristic.FirmwareRevision, settings_1.PLUGIN_VERSION);
        const activeSubtypes = new Set();
        for (const button of device.buttons) {
            const btnName = sanitizeHomeKitName(button.displayName, `${keypadName} Button ${button.componentNumber}`);
            const subtype = `btn-${button.componentNumber}`;
            activeSubtypes.add(subtype);
            let svc = this.accessory.getServiceById(Service.Switch, subtype);
            if (!svc) {
                svc = this.accessory.addService(Service.Switch, btnName, subtype);
            }
            svc.displayName = btnName;
            svc.setCharacteristic(Characteristic.Name, btnName);
            if (!svc.testCharacteristic(Characteristic.ConfiguredName)) {
                svc.addOptionalCharacteristic(Characteristic.ConfiguredName);
            }
            svc.setCharacteristic(Characteristic.ConfiguredName, btnName);
            const ledComp = button.ledComponentNumber;
            svc
                .getCharacteristic(Characteristic.On)
                .onGet(() => {
                if (ledComp !== undefined) {
                    return (this.client.ledStates.get(`${this.device.integrationId}:${ledComp}`) ?? 0) > 0;
                }
                return false;
            })
                .onSet(async (value) => {
                const on = Boolean(value);
                if (on || ledComp !== undefined) {
                    this.platform.log.info(`[Keypad "${keypadName}" / "${btnName}"] Triggering #DEVICE,${this.device.integrationId},${button.componentNumber},3`);
                    await sendOrFail(this.platform, `${keypadName} / ${btnName}`, this.client.triggerButton(this.device.integrationId, button.componentNumber));
                }
                if (ledComp === undefined) {
                    const timer = setTimeout(() => {
                        svc.updateCharacteristic(Characteristic.On, false);
                    }, 350);
                    timer.unref();
                }
            });
            this.buttonServices.set(button.componentNumber, svc);
        }
        // Remove stale button services if keypad layout changed
        for (const existing of [...this.accessory.services]) {
            if (existing.subtype?.startsWith('btn-') && !activeSubtypes.has(existing.subtype)) {
                this.accessory.removeService(existing);
            }
        }
        this.client.on('ledState', (deviceId, component, state) => {
            if (deviceId !== this.device.integrationId) {
                return;
            }
            for (const button of this.device.buttons) {
                if (button.ledComponentNumber === component) {
                    const svc = this.buttonServices.get(button.componentNumber);
                    if (svc) {
                        svc.updateCharacteristic(Characteristic.On, state > 0);
                    }
                }
            }
        });
    }
}
exports.HomeWorksKeypadGroupedAccessory = HomeWorksKeypadGroupedAccessory;
/**
 * Exposes a HomeWorks QS Timeclock (schedule) as a HomeKit Switch (On = Normal, Off = Suspend).
 */
class HomeWorksTimeclockAccessory {
    platform;
    accessory;
    client;
    timeclock;
    service;
    normalIndex;
    suspendIndex;
    constructor(platform, accessory, client, timeclock) {
        this.platform = platform;
        this.accessory = accessory;
        this.client = client;
        this.timeclock = timeclock;
        const { Service, Characteristic } = this.platform.api.hap;
        const displayName = sanitizeHomeKitName(timeclock.name, `Timeclock ${timeclock.integrationId}`);
        this.normalIndex = timeclock.modes.find((m) => /^normal$/i.test(m.name))?.index ?? 3;
        this.suspendIndex = timeclock.modes.find((m) => /^suspend$/i.test(m.name))?.index ?? 1;
        this.accessory
            .getService(Service.AccessoryInformation)
            .setCharacteristic(Characteristic.Manufacturer, 'Lutron')
            .setCharacteristic(Characteristic.Model, 'HomeWorks QS Timeclock')
            .setCharacteristic(Characteristic.SerialNumber, `TC-${timeclock.integrationId}`)
            .setCharacteristic(Characteristic.FirmwareRevision, settings_1.PLUGIN_VERSION);
        this.service =
            this.accessory.getService(Service.Switch) || this.accessory.addService(Service.Switch, displayName);
        this.service.setCharacteristic(Characteristic.Name, displayName);
        this.service
            .getCharacteristic(Characteristic.On)
            .onGet(() => {
            const mode = this.client.timeclockModes.get(this.timeclock.integrationId);
            return mode === undefined ? true : mode !== this.suspendIndex;
        })
            .onSet(async (value) => {
            const enabled = Boolean(value);
            const targetMode = enabled ? this.normalIndex : this.suspendIndex;
            await sendOrFail(this.platform, displayName, this.client.setTimeclockMode(this.timeclock.integrationId, targetMode));
        });
        this.client.on('timeclockMode', (timeclockId, mode) => {
            if (timeclockId === this.timeclock.integrationId) {
                this.service.updateCharacteristic(Characteristic.On, mode !== this.suspendIndex);
            }
        });
    }
}
exports.HomeWorksTimeclockAccessory = HomeWorksTimeclockAccessory;
/**
 * Combines separate HomeWorks QS Open, Close, and optional Stop outputs + CCI/LED sensor
 * into a single HomeKit GarageDoorOpener accessory.
 * Tapping the tile while the door/gate is OPENING or CLOSING triggers Stop (when configured).
 */
class HomeWorksGarageDoorAccessory {
    platform;
    accessory;
    client;
    config;
    service;
    currentDoorState;
    targetDoorState;
    travelTimer;
    lastCommandAt = 0;
    constructor(platform, accessory, client, config) {
        this.platform = platform;
        this.accessory = accessory;
        this.client = client;
        this.config = config;
        const { Service, Characteristic } = this.platform;
        const displayName = sanitizeHomeKitName(config.name, 'Garage Door');
        const infoService = this.accessory.getService(Service.AccessoryInformation);
        infoService
            .setCharacteristic(Characteristic.Name, displayName)
            .setCharacteristic(Characteristic.Manufacturer, 'Lutron')
            .setCharacteristic(Characteristic.Model, 'HomeWorks QS Gate / Garage Door')
            .setCharacteristic(Characteristic.SerialNumber, `HWQS-GARAGE-${config.openOutputId}-${config.closeOutputId}`)
            .setCharacteristic(Characteristic.FirmwareRevision, settings_1.PLUGIN_VERSION);
        this.service =
            this.accessory.getService(Service.GarageDoorOpener) ||
                this.accessory.addService(Service.GarageDoorOpener, displayName);
        this.service.displayName = displayName;
        this.service.setCharacteristic(Characteristic.Name, displayName);
        if (!this.service.testCharacteristic(Characteristic.ConfiguredName)) {
            this.service.addOptionalCharacteristic(Characteristic.ConfiguredName);
        }
        this.service.setCharacteristic(Characteristic.ConfiguredName, displayName);
        const savedClosed = this.accessory.context.isClosed;
        const initialClosed = typeof savedClosed === 'boolean' ? savedClosed : true;
        this.currentDoorState = initialClosed
            ? Characteristic.CurrentDoorState.CLOSED
            : Characteristic.CurrentDoorState.OPEN;
        this.targetDoorState = initialClosed
            ? Characteristic.TargetDoorState.CLOSED
            : Characteristic.TargetDoorState.OPEN;
        if (config.sensorMode === 'led' &&
            config.sensorDeviceId !== undefined &&
            config.sensorComponentNumber !== undefined) {
            const initialLed = this.client.ledStates.get(`${config.sensorDeviceId}:${config.sensorComponentNumber}`);
            if (initialLed !== undefined) {
                this.applySensorActive(initialLed > 0, false);
            }
        }
        this.service
            .getCharacteristic(Characteristic.CurrentDoorState)
            .onGet(() => this.currentDoorState);
        this.service
            .getCharacteristic(Characteristic.TargetDoorState)
            .onGet(() => this.targetDoorState)
            .onSet(async (value) => {
            await this.handleTargetDoorStateSet(Number(value));
        });
        this.service
            .getCharacteristic(Characteristic.ObstructionDetected)
            .onGet(() => false);
        if (config.sensorDeviceId !== undefined && config.sensorComponentNumber !== undefined) {
            const targetDev = config.sensorDeviceId;
            const targetComp = config.sensorComponentNumber;
            if (config.sensorMode === 'cci') {
                this.client.on('buttonPress', (deviceId, component) => {
                    if (deviceId === targetDev && component === targetComp) {
                        this.applySensorActive(true, true);
                    }
                });
                this.client.on('buttonRelease', (deviceId, component) => {
                    if (deviceId === targetDev && component === targetComp) {
                        this.applySensorActive(false, true);
                    }
                });
            }
            else {
                this.client.on('ledState', (deviceId, component, state) => {
                    if (deviceId === targetDev && component === targetComp) {
                        this.applySensorActive(state > 0, true);
                    }
                });
            }
        }
        this.platform.log.info(`[GarageDoor "${displayName}"] Ready (type=${config.actionType}${config.actionType === 'button' ? `:${config.actionDeviceId}` : ''}, open=${config.openOutputId}, close=${config.closeOutputId}, stop=${config.stopOutputId ?? 'none'}, sensor=${config.sensorDeviceId ?? 'none'}:${config.sensorComponentNumber ?? 'none'} [${config.sensorMode}], closedWhenActive=${config.closedWhenActive}, travel=${config.travelTimeSeconds}s)`);
    }
    clearTravelTimer() {
        if (this.travelTimer) {
            clearTimeout(this.travelTimer);
            this.travelTimer = undefined;
        }
    }
    applySensorActive(active, pushToHomeKit) {
        const { Characteristic } = this.platform;
        const isClosed = this.config.closedWhenActive ? active : !active;
        this.clearTravelTimer();
        this.accessory.context.isClosed = isClosed;
        this.currentDoorState = isClosed
            ? Characteristic.CurrentDoorState.CLOSED
            : Characteristic.CurrentDoorState.OPEN;
        this.targetDoorState = isClosed
            ? Characteristic.TargetDoorState.CLOSED
            : Characteristic.TargetDoorState.OPEN;
        if (pushToHomeKit) {
            this.platform.log.info(`[GarageDoor "${this.config.name}"] Sensor active=${active} -> ${isClosed ? 'CLOSED' : 'OPEN'}`);
            this.service.updateCharacteristic(Characteristic.CurrentDoorState, this.currentDoorState);
            this.service.updateCharacteristic(Characteristic.TargetDoorState, this.targetDoorState);
        }
    }
    async triggerAction(targetId, label) {
        if (this.config.actionType === 'button' && this.config.actionDeviceId !== undefined) {
            this.platform.log.info(`[GarageDoor "${this.config.name}"] ${label} -> #DEVICE,${this.config.actionDeviceId},${targetId},3`);
            await sendOrFail(this.platform, `GarageDoor ${this.config.name}`, this.client.triggerButton(this.config.actionDeviceId, targetId));
        }
        else {
            this.platform.log.info(`[GarageDoor "${this.config.name}"] ${label} -> #OUTPUT,${targetId},1,100`);
            await sendOrFail(this.platform, `GarageDoor ${this.config.name}`, this.client.setOutputLevel(targetId, 100));
        }
    }
    async handleTargetDoorStateSet(target) {
        const { Characteristic } = this.platform;
        const now = Date.now();
        if (now - this.lastCommandAt < 1000) {
            this.platform.log.debug(`[GarageDoor "${this.config.name}"] Ignoring duplicate TargetDoorState=${target} within 1s`);
            return;
        }
        this.lastCommandAt = now;
        const isMoving = this.currentDoorState === Characteristic.CurrentDoorState.OPENING ||
            this.currentDoorState === Characteristic.CurrentDoorState.CLOSING;
        if (isMoving && this.config.stopOutputId !== undefined) {
            await this.triggerAction(this.config.stopOutputId, 'Tap while moving -> STOP');
            this.clearTravelTimer();
            this.targetDoorState = target;
            this.currentDoorState = Characteristic.CurrentDoorState.STOPPED;
            this.service.updateCharacteristic(Characteristic.CurrentDoorState, this.currentDoorState);
            return;
        }
        const wantsOpen = target === Characteristic.TargetDoorState.OPEN;
        const targetId = wantsOpen ? this.config.openOutputId : this.config.closeOutputId;
        await this.triggerAction(targetId, wantsOpen ? 'OPEN' : 'CLOSE');
        this.targetDoorState = wantsOpen
            ? Characteristic.TargetDoorState.OPEN
            : Characteristic.TargetDoorState.CLOSED;
        this.currentDoorState = wantsOpen
            ? Characteristic.CurrentDoorState.OPENING
            : Characteristic.CurrentDoorState.CLOSING;
        this.service.updateCharacteristic(Characteristic.CurrentDoorState, this.currentDoorState);
        this.clearTravelTimer();
        if (this.config.travelTimeSeconds > 0) {
            this.travelTimer = setTimeout(() => {
                this.travelTimer = undefined;
                this.accessory.context.isClosed = !wantsOpen;
                this.currentDoorState = wantsOpen
                    ? Characteristic.CurrentDoorState.OPEN
                    : Characteristic.CurrentDoorState.CLOSED;
                this.service.updateCharacteristic(Characteristic.CurrentDoorState, this.currentDoorState);
            }, this.config.travelTimeSeconds * 1000);
            this.travelTimer.unref();
        }
    }
}
exports.HomeWorksGarageDoorAccessory = HomeWorksGarageDoorAccessory;
//# sourceMappingURL=platformAccessory.js.map