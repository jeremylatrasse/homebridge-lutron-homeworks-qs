import type { PlatformAccessory } from 'homebridge';
import { HomeWorksLipClient } from './lipClient';
import { GarageDoorConfig, HomeWorksQsPlatform } from './platform';
import { HomeWorksButton, HomeWorksDevice, HomeWorksOutput, HomeWorksTimeclock } from './xmlParser';
export declare function sanitizeHomeKitName(rawName: string | undefined, fallback?: string): string;
/**
 * Exposes a HomeWorks QS Output (dimmer, switch, fan, shade, or pulsed CCO) as a HomeKit accessory.
 */
export declare class HomeWorksOutputAccessory {
    private readonly platform;
    private readonly accessory;
    private readonly client;
    private readonly output;
    private readonly service;
    private targetLevel;
    constructor(platform: HomeWorksQsPlatform, accessory: PlatformAccessory, client: HomeWorksLipClient, output: HomeWorksOutput);
    private setDisplayNames;
    private configureDimmer;
    private configureSwitch;
    private configureFan;
    private configureShade;
    private pushLevelUpdate;
}
/**
 * Exposes a HomeWorks QS Phantom (or physical) Keypad button as a HomeKit Switch tile.
 * Pressing ON triggers LIP `#DEVICE,<id>,<btn>,3` + `#DEVICE,<id>,<btn>,4`.
 * When an LED component is paired, `On` reflects live LED state; otherwise it auto-resets to OFF.
 */
export declare class HomeWorksButtonAccessory {
    private readonly platform;
    private readonly accessory;
    private readonly client;
    private readonly device;
    private readonly button;
    private readonly service;
    constructor(platform: HomeWorksQsPlatform, accessory: PlatformAccessory, client: HomeWorksLipClient, device: HomeWorksDevice, button: HomeWorksButton);
}
/**
 * Exposes an entire HomeWorks QS Keypad (e.g. a Phantom Keypad) as 1 unified HomeKit accessory
 * containing one Switch service per button (with ConfiguredName + live LED feedback).
 * Greatly reduces accessory count on a Child Bridge (e.g. 76 Phantom buttons -> 9 accessories).
 */
export declare class HomeWorksKeypadGroupedAccessory {
    private readonly platform;
    private readonly accessory;
    private readonly client;
    private readonly device;
    private readonly buttonServices;
    constructor(platform: HomeWorksQsPlatform, accessory: PlatformAccessory, client: HomeWorksLipClient, device: HomeWorksDevice);
}
/**
 * Exposes a HomeWorks QS Timeclock (schedule) as a HomeKit Switch (On = Normal, Off = Suspend).
 */
export declare class HomeWorksTimeclockAccessory {
    private readonly platform;
    private readonly accessory;
    private readonly client;
    private readonly timeclock;
    private readonly service;
    private readonly normalIndex;
    private readonly suspendIndex;
    constructor(platform: HomeWorksQsPlatform, accessory: PlatformAccessory, client: HomeWorksLipClient, timeclock: HomeWorksTimeclock);
}
/**
 * Combines separate HomeWorks QS Open, Close, and optional Stop outputs + CCI/LED sensor
 * into a single HomeKit GarageDoorOpener accessory.
 * Tapping the tile while the door/gate is OPENING or CLOSING triggers Stop (when configured).
 */
export declare class HomeWorksGarageDoorAccessory {
    private readonly platform;
    private readonly accessory;
    private readonly client;
    private readonly config;
    private readonly service;
    private currentDoorState;
    private targetDoorState;
    private travelTimer?;
    private lastCommandAt;
    constructor(platform: HomeWorksQsPlatform, accessory: PlatformAccessory, client: HomeWorksLipClient, config: GarageDoorConfig);
    private clearTravelTimer;
    private applySensorActive;
    private triggerAction;
    private handleTargetDoorStateSet;
}
