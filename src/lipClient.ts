import { EventEmitter } from 'node:events';
import * as http from 'node:http';
import * as net from 'node:net';
import {
  HOMEWORKS_DEFAULT_HTTP_PORT,
  HOMEWORKS_DEFAULT_PORT,
} from './settings';
import { ParsedHomeWorksDatabase, parseHomeWorksXml } from './xmlParser';

export interface HomeWorksClientConfig {
  host: string;
  backupHost?: string;
  port?: number;
  httpPort?: number;
  username?: string;
  password?: string;
  reconnectInterval?: number; // seconds, default 5
  heartbeatInterval?: number; // seconds, default 30
  connectTimeoutMs?: number; // ms, default 5000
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
export function validateHomeWorksHost(host: string): { valid: boolean; reason?: string } {
  if (typeof host !== 'string' || !host.trim()) {
    return { valid: false, reason: 'Host is empty or undefined.' };
  }
  const trimmed = host.trim();

  if (/^[0-9.]+$/.test(trimmed)) {
    const octets = trimmed.split('.');
    if (octets.length !== 4) {
      return {
        valid: false,
        reason: `Invalid IPv4 address '${trimmed}': an IPv4 address must contain exactly 4 octets (found ${octets.length}). Example: 172.16.1.81`,
      };
    }
    for (let i = 0; i < octets.length; i++) {
      const octet = octets[i];
      if (octet === '' || isNaN(Number(octet))) {
        return {
          valid: false,
          reason: `Invalid IPv4 address '${trimmed}': octet #${i + 1} is empty or non-numeric.`,
        };
      }
      const num = Number(octet);
      if (num < 0 || num > 255) {
        return {
          valid: false,
          reason: `Invalid IPv4 address '${trimmed}': octet #${i + 1} ('${octet}') is out of range 0-255.`,
        };
      }
      if (octet.length > 1 && octet.startsWith('0')) {
        return {
          valid: false,
          reason: `Invalid IPv4 address '${trimmed}': octet #${i + 1} ('${octet}') cannot have leading zeroes.`,
        };
      }
    }
    return { valid: true };
  }

  const parts = trimmed.split('.');
  if (parts.some((p) => p.length === 0)) {
    return { valid: false, reason: `Invalid hostname '${trimmed}': consecutive or trailing dots.` };
  }
  const lastPart = parts[parts.length - 1];
  if (/^[0-9]+$/.test(lastPart)) {
    return {
      valid: false,
      reason: `Invalid host '${trimmed}': looks like an incomplete IPv4 address with ${parts.length} octets.`,
    };
  }

  return { valid: true };
}

/**
 * Fetches and parses `DbXmlInfo.xml` from a HomeWorks QS processor over HTTP,
 * with optional failover to `backupHost`.
 */
export async function fetchHomeWorksDatabase(options: {
  host: string;
  backupHost?: string;
  httpPort?: number;
  username?: string;
  password?: string;
  timeoutMs?: number;
}): Promise<ParsedHomeWorksDatabase> {
  const fetchSingle = (targetHost: string): Promise<ParsedHomeWorksDatabase> => {
    const port = options.httpPort || HOMEWORKS_DEFAULT_HTTP_PORT;
    const username = options.username ?? 'lutron';
    const password = options.password ?? 'lutron';
    const timeoutMs = options.timeoutMs ?? 8000;
    const authHeader = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;

    return new Promise((resolve, reject) => {
      let settled = false;
      const finishResolve = (db: ParsedHomeWorksDatabase): void => {
        if (!settled) {
          settled = true;
          resolve(db);
        }
      };
      const finishReject = (err: unknown): void => {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      };

      const req = http.get(
        {
          host: targetHost,
          port,
          path: '/DbXmlInfo.xml',
          headers: { Authorization: authHeader },
          timeout: timeoutMs,
        },
        (res) => {
          if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            finishReject(new Error(`HTTP ${res.statusCode ?? 'unknown'} fetching /DbXmlInfo.xml from ${targetHost}:${port}`));
            return;
          }
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('error', finishReject);
          res.on('aborted', () => {
            finishReject(new Error(`Connection aborted fetching /DbXmlInfo.xml from ${targetHost}:${port}`));
          });
          res.on('close', () => {
            if (!settled) {
              finishReject(new Error(`Response closed before completing /DbXmlInfo.xml from ${targetHost}:${port}`));
            }
          });
          res.on('end', () => {
            try {
              const xml = Buffer.concat(chunks).toString('utf8');
              finishResolve(parseHomeWorksXml(xml));
            } catch (err) {
              finishReject(err);
            }
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error(`Timeout fetching /DbXmlInfo.xml from ${targetHost}:${port}`));
      });
      req.on('error', finishReject);
      req.on('close', () => {
        if (!settled) {
          finishReject(new Error(`Request closed before completing /DbXmlInfo.xml from ${targetHost}:${port}`));
        }
      });
    });
  };

  try {
    return await fetchSingle(options.host);
  } catch (primaryErr) {
    if (options.backupHost && options.backupHost.trim() && options.backupHost.trim() !== options.host.trim()) {
      return await fetchSingle(options.backupHost.trim());
    }
    throw primaryErr;
  }
}

type LipAuthState = 'disconnected' | 'connecting' | 'awaiting_login' | 'awaiting_password' | 'ready';

interface QueuedCommand {
  command: string;
  expiresAt: number | null;
  timer?: NodeJS.Timeout;
  resolve: () => void;
  reject: (err: Error) => void;
}

const DEFAULT_COMMAND_TTL_MS = 5000;

/**
 * Lutron Integration Protocol (LIP) TCP/Telnet client for HomeWorks QS (default port 23).
 */
export class HomeWorksLipClient extends EventEmitter {
  public readonly config: Required<HomeWorksClientConfig>;
  public readonly outputLevels = new Map<number, number>();
  public readonly ledStates = new Map<string, number>();
  public readonly timeclockModes = new Map<number, number>();

  private socket: net.Socket | null = null;
  private authState: LipAuthState = 'disconnected';
  private isDestroyed = false;
  private activeHost: string;
  private buffer = '';
  private commandQueue: QueuedCommand[] = [];
  private reconnectTimer?: NodeJS.Timeout;
  private heartbeatTimer?: NodeJS.Timeout;
  private connectTimeoutTimer?: NodeJS.Timeout;
  private drainTimer?: NodeJS.Timeout;

  constructor(
    config: HomeWorksClientConfig,
    private readonly log: LoggerLike,
  ) {
    super();
    // Each output/keypad accessory subscribes to outputLevel/ledState events on this shared client.
    this.setMaxListeners(0);
    const validation = validateHomeWorksHost(config.host);
    if (!validation.valid) {
      throw new Error(`[HomeWorksLipClient] ${validation.reason}`);
    }

    const backupHost = typeof config.backupHost === 'string' ? config.backupHost.trim() : '';
    if (backupHost) {
      const backupValidation = validateHomeWorksHost(backupHost);
      if (!backupValidation.valid) {
        throw new Error(`[HomeWorksLipClient] Invalid backupHost: ${backupValidation.reason}`);
      }
    }

    this.config = {
      host: config.host.trim(),
      backupHost,
      port: config.port || HOMEWORKS_DEFAULT_PORT,
      httpPort: config.httpPort || HOMEWORKS_DEFAULT_HTTP_PORT,
      username: config.username ?? 'lutron',
      password: config.password ?? 'lutron',
      reconnectInterval: config.reconnectInterval || 5,
      heartbeatInterval: config.heartbeatInterval || 30,
      connectTimeoutMs: config.connectTimeoutMs || 5000,
    };
    this.activeHost = this.config.host;
  }

  public isReady(): boolean {
    return this.authState === 'ready' && this.socket !== null && !this.socket.destroyed;
  }

  public start(): void {
    this.isDestroyed = false;
    this.connect();
    this.startHeartbeat();
  }

  public stop(): void {
    this.isDestroyed = true;
    this.clearTimers();
    const pending = this.commandQueue.splice(0, this.commandQueue.length);
    for (const item of pending) {
      if (item.timer) {
        clearTimeout(item.timer);
      }
      item.reject(new Error(`[${this.config.host}] Command "${item.command}" cancelled: client stopped`));
    }
    this.disconnect();
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = undefined;
    }
    if (this.drainTimer) {
      clearTimeout(this.drainTimer);
      this.drainTimer = undefined;
    }
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = undefined;
    }
  }

  private connect(): void {
    if (this.isDestroyed || this.socket || this.authState !== 'disconnected') {
      return;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }

    this.authState = 'connecting';
    this.buffer = '';
    this.log.debug(`[${this.activeHost}] Connecting to HomeWorks QS LIP on port ${this.config.port}...`);

    const socket = new net.Socket();
    this.socket = socket;
    socket.setNoDelay(true);
    socket.setKeepAlive(true, 15000);

    this.clearConnectTimeout();
    this.connectTimeoutTimer = setTimeout(() => {
      this.connectTimeoutTimer = undefined;
      if (this.authState !== 'ready') {
        this.log.warn(`[${this.activeHost}] LIP connect/login timed out after ${this.config.connectTimeoutMs}ms`);
        this.handleSocketClose();
      }
    }, this.config.connectTimeoutMs);

    socket.on('connect', () => {
      if (this.socket !== socket) {
        return;
      }
      this.authState = 'awaiting_login';
      this.log.debug(`[${this.activeHost}] TCP connected, waiting for LIP login prompt...`);
    });

    socket.on('data', (chunk: Buffer) => {
      if (this.socket !== socket) {
        return;
      }
      this.handleIncomingData(chunk.toString('utf8'));
    });

    socket.on('error', (err: Error) => {
      if (this.socket !== socket) {
        return;
      }
      this.log.debug(`[${this.config.host}] LIP socket error: ${err.message}`);
    });

    socket.on('close', () => {
      if (this.socket !== socket) {
        return;
      }
      this.handleSocketClose();
    });

    socket.connect(this.config.port, this.activeHost);
  }

  private disconnect(): void {
    this.clearConnectTimeout();
    if (this.drainTimer) {
      clearTimeout(this.drainTimer);
      this.drainTimer = undefined;
    }
    if (this.socket) {
      const sock = this.socket;
      const wasReady = this.authState === 'ready';
      this.socket = null;
      this.authState = 'disconnected';
      try {
        sock.removeAllListeners();
        if (wasReady && !sock.destroyed && sock.writable) {
          sock.end();
          const forceDestroy = setTimeout(() => {
            if (!sock.destroyed) {
              sock.destroy();
            }
          }, 150);
          forceDestroy.unref();
        } else {
          sock.destroy();
        }
      } catch {
        try {
          sock.destroy();
        } catch {
          // ignore
        }
      }
    } else {
      this.authState = 'disconnected';
    }
  }

  private handleSocketClose(): void {
    const wasReady = this.authState === 'ready';
    this.disconnect();
    if (wasReady) {
      this.emit('disconnected');
    }

    if (this.config.backupHost && this.config.backupHost !== this.config.host) {
      this.activeHost = this.activeHost === this.config.host ? this.config.backupHost : this.config.host;
    }

    if (!this.isDestroyed && !this.reconnectTimer) {
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = undefined;
        this.connect();
      }, this.config.reconnectInterval * 1000);
    }
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    this.heartbeatTimer = setInterval(() => {
      if (this.isDestroyed) {
        return;
      }
      if (this.isReady()) {
        this.sendRaw('?SYSTEM,1');
      } else if (this.authState === 'disconnected') {
        this.connect();
      }
    }, this.config.heartbeatInterval * 1000);
    this.heartbeatTimer.unref();
  }

  private handleIncomingData(chunk: string): void {
    const cleaned = chunk.replace(/\0/g, '');
    this.buffer += cleaned;

    if (this.authState !== 'ready') {
      if (this.authState === 'awaiting_login' && /login:\s*$/i.test(this.buffer)) {
        this.authState = 'awaiting_password';
        this.buffer = '';
        this.socket?.write(`${this.config.username}\r\n`);
        return;
      }
      if (this.authState === 'awaiting_password' && /password:\s*$/i.test(this.buffer)) {
        this.buffer = '';
        this.socket?.write(`${this.config.password}\r\n`);
        return;
      }
      if (/(?:QNET|QSE|GNET|LNET)>\s*$/i.test(this.buffer)) {
        this.clearConnectTimeout();
        this.authState = 'ready';
        this.buffer = '';
        this.log.info(`[${this.config.host}] Connected and authenticated to HomeWorks QS LIP.`);
        this.emit('ready');
        this.scheduleQueueDrain();
        return;
      }
    }

    // Parse complete lines
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.replace(/^(?:QNET|QSE|GNET|LNET)>\s*/i, '').trim();
      if (!line) {
        continue;
      }
      this.parseLipLine(line);
    }
  }

  private parseLipLine(line: string): void {
    this.log.debug(`[${this.config.host} RX] ${line}`);

    // ~OUTPUT,<IntegrationID>,1,<Level>
    if (line.startsWith('~OUTPUT,')) {
      const parts = line.split(',');
      const id = parseInt(parts[1], 10);
      const action = parseInt(parts[2], 10);
      const level = parseFloat(parts[3]);
      if (Number.isFinite(id) && action === 1 && Number.isFinite(level)) {
        const clamped = Math.min(100, Math.max(0, level));
        this.outputLevels.set(id, clamped);
        this.emit('outputLevel', id, clamped);
      }
      return;
    }

    // ~DEVICE,<IntegrationID>,<ComponentNumber>,<ActionNumber>[,<Parameters>]
    if (line.startsWith('~DEVICE,')) {
      const parts = line.split(',');
      const deviceId = parseInt(parts[1], 10);
      const component = parseInt(parts[2], 10);
      const action = parseInt(parts[3], 10);
      if (!Number.isFinite(deviceId) || !Number.isFinite(component) || !Number.isFinite(action)) {
        return;
      }

      if (action === 3) {
        this.emit('buttonPress', deviceId, component);
      } else if (action === 4) {
        this.emit('buttonRelease', deviceId, component);
      } else if (action === 9) {
        const state = parseInt(parts[4] || '0', 10);
        const key = `${deviceId}:${component}`;
        this.ledStates.set(key, Number.isFinite(state) ? state : 0);
        this.emit('ledState', deviceId, component, Number.isFinite(state) ? state : 0);
      }
      return;
    }

    // ~GROUP,<IntegrationID>,3,<State> (Occupancy)
    if (line.startsWith('~GROUP,')) {
      const parts = line.split(',');
      const groupId = parseInt(parts[1], 10);
      const action = parseInt(parts[2], 10);
      const state = parseInt(parts[3] || '0', 10);
      if (Number.isFinite(groupId) && action === 3) {
        this.emit('occupancyState', groupId, state === 3 || state === 1);
      }
      return;
    }

    // ~TIMECLOCK,<IntegrationID>,1,<ModeIndex>
    if (line.startsWith('~TIMECLOCK,')) {
      const parts = line.split(',');
      const timeclockId = parseInt(parts[1], 10);
      const action = parseInt(parts[2], 10);
      const mode = parseInt(parts[3] || '0', 10);
      if (Number.isFinite(timeclockId) && action === 1 && Number.isFinite(mode)) {
        this.timeclockModes.set(timeclockId, mode);
        this.emit('timeclockMode', timeclockId, mode);
      }
    }
  }

  public sendRaw(command: string, options?: { ttlMs?: number | null }): Promise<void> {
    const trimmed = command.trim();
    if (!trimmed) {
      return Promise.resolve();
    }
    if (this.isDestroyed) {
      return Promise.reject(new Error(`[${this.config.host}] Cannot send "${trimmed}": client is stopped`));
    }

    const isStatusQuery = trimmed.startsWith('?');
    const ttlMs =
      options?.ttlMs === null || (options?.ttlMs === undefined && isStatusQuery)
        ? null
        : typeof options?.ttlMs === 'number' && options.ttlMs > 0
          ? options.ttlMs
          : DEFAULT_COMMAND_TTL_MS;

    return new Promise((resolve, reject) => {
      const item: QueuedCommand = {
        command: trimmed,
        expiresAt: ttlMs !== null ? Date.now() + ttlMs : null,
        resolve,
        reject,
      };
      if (ttlMs !== null) {
        item.timer = setTimeout(() => {
          const idx = this.commandQueue.indexOf(item);
          if (idx !== -1) {
            this.commandQueue.splice(idx, 1);
          }
          this.log.warn(`[${this.config.host}] Dropping queued command "${trimmed}" after ${ttlMs}ms (processor offline).`);
          reject(new Error(`[${this.config.host}] Command "${trimmed}" timed out after ${ttlMs}ms`));
        }, ttlMs);
        item.timer.unref();
      }

      this.commandQueue.push(item);
      if (this.isReady()) {
        this.scheduleQueueDrain();
      } else if (this.authState === 'disconnected' && !this.isDestroyed) {
        this.connect();
      }
    });
  }

  private scheduleQueueDrain(): void {
    if (this.drainTimer || !this.isReady() || this.commandQueue.length === 0) {
      return;
    }
    const next = this.commandQueue.shift()!;
    if (next.timer) {
      clearTimeout(next.timer);
    }
    if (next.expiresAt !== null && Date.now() > next.expiresAt) {
      this.log.warn(`[${this.config.host}] Dropping expired command "${next.command}" before send.`);
      next.reject(new Error(`[${this.config.host}] Command "${next.command}" expired before send`));
    } else if (this.socket && !this.socket.destroyed && this.socket.writable !== false) {
      this.log.debug(`[${this.config.host} TX] ${next.command}`);
      try {
        this.socket.write(`${next.command}\r\n`, (err) => {
          if (err) {
            next.reject(err);
          } else {
            next.resolve();
          }
        });
      } catch (err) {
        next.reject(err instanceof Error ? err : new Error(String(err)));
      }
    } else {
      next.reject(new Error(`[${this.config.host}] Socket not writable for command "${next.command}"`));
    }
    if (this.commandQueue.length > 0) {
      this.drainTimer = setTimeout(() => {
        this.drainTimer = undefined;
        this.scheduleQueueDrain();
      }, 25);
    }
  }

  // --- High-Level Control & Query Commands ---

  public async setOutputLevel(integrationId: number, level: number, fadeSeconds?: number): Promise<void> {
    const clamped = Math.min(100, Math.max(0, level));
    const rounded = Number(clamped.toFixed(2));
    const cmd =
      typeof fadeSeconds === 'number' && fadeSeconds >= 0
        ? `#OUTPUT,${integrationId},1,${rounded},${fadeSeconds}`
        : `#OUTPUT,${integrationId},1,${rounded}`;
    await this.sendRaw(cmd);
    this.outputLevels.set(integrationId, rounded);
  }

  public queryOutputLevel(integrationId: number): void {
    void this.sendRaw(`?OUTPUT,${integrationId},1`, { ttlMs: null }).catch(() => {
      // Query will be retried on next reconnect/ready event.
    });
  }

  public async pressButton(deviceId: number, componentNumber: number): Promise<void> {
    await this.sendRaw(`#DEVICE,${deviceId},${componentNumber},3`);
  }

  public async releaseButton(deviceId: number, componentNumber: number): Promise<void> {
    await this.sendRaw(`#DEVICE,${deviceId},${componentNumber},4`);
  }

  public async triggerButton(deviceId: number, componentNumber: number): Promise<void> {
    await this.pressButton(deviceId, componentNumber);
    const timer = setTimeout(() => {
      if (!this.isDestroyed) {
        void this.releaseButton(deviceId, componentNumber).catch(() => {
          // Ignore release failures if processor disconnected after press.
        });
      }
    }, 100);
    timer.unref();
  }

  public queryLedState(deviceId: number, ledComponentNumber: number): void {
    void this.sendRaw(`?DEVICE,${deviceId},${ledComponentNumber},9`, { ttlMs: null }).catch(() => {
      // Query will be retried on next reconnect/ready event.
    });
  }

  public queryTimeclockMode(timeclockId: number): void {
    void this.sendRaw(`?TIMECLOCK,${timeclockId},1`, { ttlMs: null }).catch(() => {
      // Query will be retried on next reconnect/ready event.
    });
  }

  public async setTimeclockMode(timeclockId: number, modeIndex: number): Promise<void> {
    await this.sendRaw(`#TIMECLOCK,${timeclockId},1,${modeIndex}`);
    this.timeclockModes.set(timeclockId, modeIndex);
  }

  public async triggerTimeclockEvent(timeclockId: number, eventNumber: number): Promise<void> {
    await this.sendRaw(`#TIMECLOCK,${timeclockId},5,${eventNumber}`);
  }
}
