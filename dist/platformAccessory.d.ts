import type { PlatformAccessory } from 'homebridge';
import { HomeWorksLipClient } from './lipClient';
import { HomeWorksQsPlatform } from './platform';
import { HomeWorksButton, HomeWorksDevice, HomeWorksOutput } from './xmlParser';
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
