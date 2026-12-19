import type { API, Characteristic, DynamicPlatformPlugin, Logger, PlatformAccessory, PlatformConfig, Service } from 'homebridge';
import { HomeWorksOutput } from './xmlParser';
export type KeypadAccessoryMode = 'grouped' | 'individual';
export interface AccessoryOverride {
    integrationId: number;
    customName?: string;
    hidden?: boolean;
}
export interface GarageDoorConfig {
    name: string;
    actionType: 'output' | 'button';
    actionDeviceId?: number;
    openOutputId: number;
    closeOutputId: number;
    stopOutputId?: number;
    sensorDeviceId?: number;
    sensorComponentNumber?: number;
    sensorMode: 'led' | 'cci';
    closedWhenActive: boolean;
    travelTimeSeconds: number;
    hideSourceOutputs: boolean;
}
export interface HomeWorksProcessorConfig {
    name: string;
    host: string;
    backupHost?: string;
    port?: number;
    httpPort?: number;
    username?: string;
    password?: string;
    exposeOutputs?: boolean;
    exposePhantomButtons?: boolean;
    exposePhysicalKeypads?: boolean;
    exposeTimeclocks?: boolean;
    prefixAreaName?: boolean;
    keypadAccessoryMode?: KeypadAccessoryMode;
    includeAreas?: string[];
    excludeAreas?: string[];
    accessoryOverrides?: AccessoryOverride[];
    garageDoors?: GarageDoorConfig[];
}
export interface NormalizedHomeWorksPlatformConfig {
    name: string;
    processors: HomeWorksProcessorConfig[];
}
export declare function formatAreaPrefix(areaName: string): string;
export declare function buildOutputDisplayName(output: HomeWorksOutput, prefixAreaName: boolean, override?: AccessoryOverride): string;
export declare function normalizePlatformConfig(config: PlatformConfig | undefined): NormalizedHomeWorksPlatformConfig;
export declare function shouldIncludeArea(areaPath: string, includeAreas: string[], excludeAreas: string[]): boolean;
export declare class HomeWorksQsPlatform implements DynamicPlatformPlugin {
    readonly log: Logger;
    readonly config: PlatformConfig;
    readonly api: API;
    readonly Service: typeof Service;
    readonly Characteristic: typeof Characteristic;
    readonly accessories: PlatformAccessory[];
    private readonly clients;
    private readonly loadedProcessorIndices;
    private readonly loadedProcessorKeys;
    private readonly seenOutputIds;
    private readonly seenDeviceIds;
    private readonly seenTimeclockIds;
    private readonly activeUUIDs;
    private discoveryRetryTimer?;
    private discoveryRetryDelayMs;
    private isShutDown;
    private readonly normalizedConfig;
    private readonly registeredPlatformName;
    constructor(log: Logger, config: PlatformConfig, api: API);
    configureAccessory(accessory: PlatformAccessory): void;
    discoverDevices(): Promise<void>;
}
