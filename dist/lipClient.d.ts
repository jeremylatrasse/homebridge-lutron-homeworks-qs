import { EventEmitter } from 'node:events';
import { ParsedHomeWorksDatabase } from './xmlParser';
export interface HomeWorksClientConfig {
    host: string;
    backupHost?: string;
    port?: number;
    httpPort?: number;
    username?: string;
    password?: string;
    reconnectInterval?: number;
    heartbeatInterval?: number;
    connectTimeoutMs?: number;
}
export interface LoggerLike {
    info(message: string, ...parameters: unknown[]): void;
    warn(message: string, ...parameters: unknown[]): void;
    error(message: string, ...parameters: unknown[]): void;
    debug(message: string, ...parameters: unknown[]): void;
}
/**
 * Validates that an IPv4 address has exactly 4 octets between 0 and 255,
 * or is a valid RFC 1123 hostname.
 */
export declare function validateHomeWorksHost(host: string): {
    valid: boolean;
    reason?: string;
};
/**
 * Fetches and parses `DbXmlInfo.xml` from a HomeWorks QS processor over HTTP,
 * with optional failover to `backupHost`.
 */
export declare function fetchHomeWorksDatabase(options: {
    host: string;
    backupHost?: string;
    httpPort?: number;
    username?: string;
    password?: string;
    timeoutMs?: number;
}): Promise<ParsedHomeWorksDatabase>;
/**
 * Lutron Integration Protocol (LIP) TCP/Telnet client for HomeWorks QS (default port 23).
 */
export declare class HomeWorksLipClient extends EventEmitter {
    private readonly log;
    readonly config: Required<HomeWorksClientConfig>;
    readonly outputLevels: Map<number, number>;
    readonly ledStates: Map<string, number>;
    readonly timeclockModes: Map<number, number>;
    private socket;
    private authState;
    private isDestroyed;
    private activeHost;
    private buffer;
    private commandQueue;
    private reconnectTimer?;
    private heartbeatTimer?;
    private connectTimeoutTimer?;
    private drainTimer?;
    constructor(config: HomeWorksClientConfig, log: LoggerLike);
    isReady(): boolean;
    start(): void;
    stop(): void;
    private clearTimers;
    private clearConnectTimeout;
    private connect;
    private disconnect;
    private handleSocketClose;
    private startHeartbeat;
    private handleIncomingData;
    private parseLipLine;
    sendRaw(command: string, options?: {
        ttlMs?: number | null;
    }): Promise<void>;
    private scheduleQueueDrain;
    setOutputLevel(integrationId: number, level: number, fadeSeconds?: number): Promise<void>;
    queryOutputLevel(integrationId: number): void;
    pressButton(deviceId: number, componentNumber: number): Promise<void>;
    releaseButton(deviceId: number, componentNumber: number): Promise<void>;
    triggerButton(deviceId: number, componentNumber: number): Promise<void>;
    queryLedState(deviceId: number, ledComponentNumber: number): void;
    queryTimeclockMode(timeclockId: number): void;
    setTimeclockMode(timeclockId: number, modeIndex: number): Promise<void>;
    triggerTimeclockEvent(timeclockId: number, eventNumber: number): Promise<void>;
}
