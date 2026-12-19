import type {
  API,
  Characteristic,
  DynamicPlatformPlugin,
  Logger,
  PlatformAccessory,
  PlatformConfig,
  Service,
} from 'homebridge';
import {
  fetchHomeWorksDatabase,
  HomeWorksLipClient,
  validateHomeWorksHost,
} from './lipClient';
import {
  HomeWorksButtonAccessory,
  HomeWorksGarageDoorAccessory,
  HomeWorksKeypadGroupedAccessory,
  HomeWorksOutputAccessory,
  HomeWorksTimeclockAccessory,
  sanitizeHomeKitName,
} from './platformAccessory';
import {
  HOMEWORKS_DEFAULT_HTTP_PORT,
  HOMEWORKS_DEFAULT_PORT,
  PLATFORM_NAME,
  PLUGIN_NAME,
  PLUGIN_VERSION,
} from './settings';
import { HomeWorksDevice, HomeWorksOutput, HomeWorksTimeclock, ParsedHomeWorksDatabase } from './xmlParser';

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

function parseIntOption(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(max, Math.max(min, Math.round(value)));
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    if (Number.isFinite(n)) {
      return Math.min(max, Math.max(min, Math.round(n)));
    }
  }
  return fallback;
}

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value.split(',').map((v) => v.trim()).filter(Boolean);
  }
  return [];
}

function normalizeOverrides(value: unknown): AccessoryOverride[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: AccessoryOverride[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const raw = item as Partial<AccessoryOverride>;
    const id = parseIntOption(raw.integrationId, 0, 1, 999999);
    if (id <= 0) {
      continue;
    }
    result.push({
      integrationId: id,
      customName: typeof raw.customName === 'string' && raw.customName.trim() ? raw.customName.trim() : undefined,
      hidden: raw.hidden === true,
    });
  }
  return result;
}

function normalizeGarageDoors(value: unknown): GarageDoorConfig[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: GarageDoorConfig[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const raw = item as Partial<GarageDoorConfig>;
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const actionType: 'output' | 'button' = raw.actionType === 'button' ? 'button' : 'output';
    const actionDeviceId = parseIntOption(raw.actionDeviceId, 0, 1, 999999);
    const openOutputId = parseIntOption(raw.openOutputId, 0, 1, 999999);
    const closeOutputId = parseIntOption(raw.closeOutputId, 0, 1, 999999);
    if (!name || openOutputId <= 0 || closeOutputId <= 0) {
      continue;
    }
    if (actionType === 'button' && actionDeviceId <= 0) {
      continue;
    }
    const stopOutputId = parseIntOption(raw.stopOutputId, 0, 1, 999999);
    const sensorDeviceId = parseIntOption(raw.sensorDeviceId, 0, 1, 999999);
    const sensorComponentNumber = parseIntOption(raw.sensorComponentNumber, 0, 1, 999999);

    result.push({
      name,
      actionType,
      actionDeviceId: actionType === 'button' ? actionDeviceId : undefined,
      openOutputId,
      closeOutputId,
      stopOutputId: stopOutputId > 0 ? stopOutputId : undefined,
      sensorDeviceId: sensorDeviceId > 0 && sensorComponentNumber > 0 ? sensorDeviceId : undefined,
      sensorComponentNumber: sensorDeviceId > 0 && sensorComponentNumber > 0 ? sensorComponentNumber : undefined,
      sensorMode: raw.sensorMode === 'cci' ? 'cci' : 'led',
      closedWhenActive: raw.closedWhenActive !== false,
      travelTimeSeconds: parseIntOption(raw.travelTimeSeconds, 20, 0, 300),
      hideSourceOutputs: raw.hideSourceOutputs !== false,
    });
  }
  return result;
}

export function formatAreaPrefix(areaName: string): string {
  return areaName
    .replace(/^\d+[\s:.-]+/, '')
    .trim();
}

export function buildOutputDisplayName(
  output: HomeWorksOutput,
  prefixAreaName: boolean,
  override?: AccessoryOverride,
): string {
  if (override?.customName) {
    return sanitizeHomeKitName(override.customName, `Output ${output.integrationId}`);
  }
  if (prefixAreaName) {
    const cleanArea = formatAreaPrefix(output.areaName);
    if (cleanArea && !output.name.toLowerCase().includes(cleanArea.toLowerCase())) {
      return sanitizeHomeKitName(`${cleanArea} ${output.name}`, `Output ${output.integrationId}`);
    }
  }
  return sanitizeHomeKitName(output.name, `Output ${output.integrationId}`);
}

export function normalizePlatformConfig(config: PlatformConfig | undefined): NormalizedHomeWorksPlatformConfig {
  const safe = config && typeof config === 'object' ? config : ({ platform: PLATFORM_NAME } as PlatformConfig);
  const name =
    typeof safe.name === 'string' && safe.name.trim() ? safe.name.trim() : 'HomeWorks QS';

  const rawList = Array.isArray(safe.processors) ? safe.processors : [];
  const processors: HomeWorksProcessorConfig[] = [];

  for (const [idx, entry] of rawList.entries()) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const raw = entry as Partial<HomeWorksProcessorConfig>;
    processors.push({
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `HomeWorks Processor ${idx + 1}`,
      host: typeof raw.host === 'string' ? raw.host.trim() : '',
      backupHost: typeof raw.backupHost === 'string' && raw.backupHost.trim() ? raw.backupHost.trim() : undefined,
      port: parseIntOption(raw.port, HOMEWORKS_DEFAULT_PORT, 1, 65535),
      httpPort: parseIntOption(raw.httpPort, HOMEWORKS_DEFAULT_HTTP_PORT, 1, 65535),
      username: typeof raw.username === 'string' && raw.username.trim() ? raw.username.trim() : 'lutron',
      password: typeof raw.password === 'string' && raw.password.length > 0 ? raw.password : 'lutron',
      exposeOutputs: raw.exposeOutputs !== false,
      exposePhantomButtons: raw.exposePhantomButtons !== false,
      exposePhysicalKeypads: raw.exposePhysicalKeypads === true,
      exposeTimeclocks: raw.exposeTimeclocks !== false,
      prefixAreaName: raw.prefixAreaName !== false,
      keypadAccessoryMode: raw.keypadAccessoryMode === 'individual' ? 'individual' : 'grouped',
      includeAreas: normalizeStringList(raw.includeAreas),
      excludeAreas: normalizeStringList(raw.excludeAreas),
      accessoryOverrides: normalizeOverrides(raw.accessoryOverrides),
      garageDoors: normalizeGarageDoors(raw.garageDoors),
    });
  }

  return { name, processors };
}

export function shouldIncludeArea(
  areaPath: string,
  includeAreas: string[],
  excludeAreas: string[],
): boolean {
  const lower = areaPath.toLowerCase();
  if (excludeAreas.length > 0 && excludeAreas.some((ex) => lower.includes(ex.toLowerCase()))) {
    return false;
  }
  if (includeAreas.length > 0) {
    return includeAreas.some((inc) => lower.includes(inc.toLowerCase()));
  }
  return true;
}

export class HomeWorksQsPlatform implements DynamicPlatformPlugin {
  public readonly Service: typeof Service;
  public readonly Characteristic: typeof Characteristic;

  public readonly accessories: PlatformAccessory[] = [];
  private readonly clients: HomeWorksLipClient[] = [];
  private readonly loadedProcessorIndices = new Set<number>();
  private readonly loadedProcessorKeys = new Set<string>();
  private readonly seenOutputIds = new Set<number>();
  private readonly seenDeviceIds = new Set<number>();
  private readonly seenTimeclockIds = new Set<number>();
  private readonly activeUUIDs = new Set<string>();
  private discoveryRetryTimer?: NodeJS.Timeout;
  private discoveryRetryDelayMs = 15_000;
  private isShutDown = false;
  private readonly normalizedConfig: NormalizedHomeWorksPlatformConfig;
  private readonly registeredPlatformName: string;

  constructor(
    public readonly log: Logger,
    public readonly config: PlatformConfig,
    public readonly api: API,
  ) {
    this.Service = this.api.hap.Service;
    this.Characteristic = this.api.hap.Characteristic;
    this.normalizedConfig = normalizePlatformConfig(this.config);
    this.registeredPlatformName = this.config?.platform
      ? String(this.config.platform).split('.').pop() || PLATFORM_NAME
      : PLATFORM_NAME;

    this.log.info(
      `Initializing HomeWorks QS Platform v${PLUGIN_VERSION}: "${this.normalizedConfig.name}"`,
    );

    this.api.on('didFinishLaunching', () => {
      this.discoverDevices().catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.log.error(`Unexpected error during device discovery: ${msg}`);
      });
    });

    this.api.on('shutdown', () => {
      this.isShutDown = true;
      if (this.discoveryRetryTimer) {
        clearTimeout(this.discoveryRetryTimer);
        this.discoveryRetryTimer = undefined;
      }
      for (const client of this.clients) {
        client.stop();
      }
    });
  }

  configureAccessory(accessory: PlatformAccessory): void {
    this.log.info('Loading accessory from cache:', accessory.displayName);
    this.accessories.push(accessory);
  }

  async discoverDevices(): Promise<void> {
    if (this.isShutDown) {
      return;
    }
    if (this.discoveryRetryTimer) {
      clearTimeout(this.discoveryRetryTimer);
      this.discoveryRetryTimer = undefined;
    }
    if (typeof this.api.isHapEnabled === 'function' && !this.api.isHapEnabled()) {
      this.log.warn(
        'HAP is disabled on this Homebridge bridge — HomeWorksQS publishes bridged HAP accessories and requires HAP to be enabled.',
      );
      return;
    }
    if (typeof this.api.isHapExternalsOnly === 'function' && this.api.isHapExternalsOnly()) {
      this.log.warn(
        'This Homebridge bridge is configured in HAP externalsOnly mode — bridged HomeWorksQS accessories will not be published.',
      );
      return;
    }

    const { processors } = this.normalizedConfig;
    if (processors.length === 0) {
      this.log.warn('No HomeWorks QS processors configured.');
      return;
    }

    const pendingRegistrations: PlatformAccessory[] = [];
    const newlyLoadedKeys = new Set<string>();
    let retryNeeded = false;
    let hasUnloadedProcessors = false;

    for (const [idx, proc] of processors.entries()) {
      if (this.loadedProcessorIndices.has(idx)) {
        continue;
      }
      if (!proc.host) {
        this.log.warn(`Processor #${idx + 1} (${proc.name}) is missing host/IP. Skipping.`);
        continue;
      }
      const validation = validateHomeWorksHost(proc.host);
      if (!validation.valid) {
        this.log.error(`Processor #${idx + 1} (${proc.name}): ${validation.reason} Skipping.`);
        continue;
      }

      let db: ParsedHomeWorksDatabase;
      try {
        db = await fetchHomeWorksDatabase({
          host: proc.host,
          backupHost: proc.backupHost,
          httpPort: proc.httpPort,
          username: proc.username,
          password: proc.password,
        });
        this.log.info(
          `[${proc.name}] Loaded DbXmlInfo.xml (${db.projectName}): ${db.areas.length} areas, ${db.outputs.length} outputs, ${db.devices.length} devices, ${db.timeclocks.length} timeclocks.`,
        );
        for (const tc of db.timeclocks) {
          if (tc.events.length > 0) {
            const eventSummary = tc.events
              .map((ev) => `${ev.name} (${ev.variableEvent || ev.time || ev.type})`)
              .join(', ');
            this.log.info(`[${proc.name}] Schedule "${tc.name}" (ID ${tc.integrationId}): ${eventSummary}`);
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.log.error(`[${proc.name}] Failed to fetch DbXmlInfo.xml from ${proc.host}:${proc.httpPort}: ${msg}`);
        retryNeeded = true;
        hasUnloadedProcessors = true;
        continue;
      }

      let client: HomeWorksLipClient;
      try {
        client = new HomeWorksLipClient(
          {
            host: proc.host,
            backupHost: proc.backupHost,
            port: proc.port,
            httpPort: proc.httpPort,
            username: proc.username,
            password: proc.password,
          },
          this.log,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.log.error(`[${proc.name}] Failed to initialize LIP client: ${msg}`);
        continue;
      }
      this.clients.push(client);
      const processorKey = proc.host.toLowerCase();
      this.loadedProcessorIndices.add(idx);
      this.loadedProcessorKeys.add(processorKey);
      newlyLoadedKeys.add(processorKey);

      const includeAreas = proc.includeAreas || [];
      const excludeAreas = proc.excludeAreas || [];
      const overrideMap = new Map<number, AccessoryOverride>();
      for (const ov of proc.accessoryOverrides || []) {
        overrideMap.set(ov.integrationId, ov);
      }

      const garageDoors = proc.garageDoors || [];
      const hiddenGarageOutputIds = new Set<number>();
      for (const gd of garageDoors) {
        if (gd.hideSourceOutputs && gd.actionType !== 'button') {
          hiddenGarageOutputIds.add(gd.openOutputId);
          hiddenGarageOutputIds.add(gd.closeOutputId);
          if (gd.stopOutputId !== undefined) {
            hiddenGarageOutputIds.add(gd.stopOutputId);
          }
        }
      }

      const outputsToExpose: HomeWorksOutput[] = proc.exposeOutputs
        ? db.outputs.filter((o) => {
            if (this.seenOutputIds.has(o.integrationId)) {
              return false;
            }
            if (overrideMap.get(o.integrationId)?.hidden || hiddenGarageOutputIds.has(o.integrationId)) {
              return false;
            }
            if (!shouldIncludeArea(o.areaPath, includeAreas, excludeAreas)) {
              return false;
            }
            this.seenOutputIds.add(o.integrationId);
            return true;
          })
        : [];

      const devicesToExpose: HomeWorksDevice[] = db.devices.filter((d) => {
        if (d.buttons.length === 0 || this.seenDeviceIds.has(d.integrationId)) {
          return false;
        }
        const allowed = d.isPhantom
          ? proc.exposePhantomButtons !== false && shouldIncludeArea(d.areaPath, includeAreas, excludeAreas)
          : proc.exposePhysicalKeypads === true && shouldIncludeArea(d.areaPath, includeAreas, excludeAreas);
        if (allowed) {
          this.seenDeviceIds.add(d.integrationId);
        }
        return allowed;
      });

      const timeclocksToExpose: HomeWorksTimeclock[] =
        proc.exposeTimeclocks !== false && includeAreas.length === 0
          ? db.timeclocks.filter((tc) => {
              if (tc.integrationId <= 0 || this.seenTimeclockIds.has(tc.integrationId)) {
                return false;
              }
              this.seenTimeclockIds.add(tc.integrationId);
              return true;
            })
          : [];

      const keypadMode = proc.keypadAccessoryMode === 'individual' ? 'individual' : 'grouped';
      let totalSelectedCount = 0;

      const prefixAreaName = proc.prefixAreaName !== false;

      for (const output of outputsToExpose) {
        totalSelectedCount++;
        const uuid = this.api.hap.uuid.generate(`homeworks-qs:${processorKey}:output:${output.integrationId}`);
        this.activeUUIDs.add(uuid);
        const displayName = buildOutputDisplayName(output, prefixAreaName, overrideMap.get(output.integrationId));
        const existing = this.accessories.find((a) => a.UUID === uuid);
        if (existing) {
          existing.displayName = displayName;
          existing.context.processorKey = processorKey;
          new HomeWorksOutputAccessory(this, existing, client, output);
          this.api.updatePlatformAccessories([existing]);
        } else {
          const acc = new this.api.platformAccessory(displayName, uuid);
          acc.context.processorKey = processorKey;
          new HomeWorksOutputAccessory(this, acc, client, output);
          pendingRegistrations.push(acc);
        }
      }

      for (const device of devicesToExpose) {
        if (keypadMode === 'grouped') {
          totalSelectedCount++;
          const uuid = this.api.hap.uuid.generate(
            `homeworks-qs:${processorKey}:device:${device.integrationId}:grouped`,
          );
          this.activeUUIDs.add(uuid);
          const rawName =
            device.areaName && !device.name.toLowerCase().startsWith(device.areaName.toLowerCase())
              ? `${device.areaName} ${device.name}`
              : device.name;
          const displayName = sanitizeHomeKitName(rawName, `Keypad ${device.integrationId}`);
          const existing = this.accessories.find((a) => a.UUID === uuid);
          if (existing) {
            existing.displayName = displayName;
            existing.context.processorKey = processorKey;
            new HomeWorksKeypadGroupedAccessory(this, existing, client, device);
            this.api.updatePlatformAccessories([existing]);
          } else {
            const acc = new this.api.platformAccessory(displayName, uuid);
            acc.context.processorKey = processorKey;
            new HomeWorksKeypadGroupedAccessory(this, acc, client, device);
            pendingRegistrations.push(acc);
          }
        } else {
          for (const button of device.buttons) {
            totalSelectedCount++;
            const uuid = this.api.hap.uuid.generate(
              `homeworks-qs:${processorKey}:device:${device.integrationId}:btn:${button.componentNumber}`,
            );
            this.activeUUIDs.add(uuid);
            const displayName = sanitizeHomeKitName(
              button.displayName,
              `${device.name} Button ${button.componentNumber}`,
            );
            const existing = this.accessories.find((a) => a.UUID === uuid);
            if (existing) {
              existing.displayName = displayName;
              existing.context.processorKey = processorKey;
              new HomeWorksButtonAccessory(this, existing, client, device, button);
              this.api.updatePlatformAccessories([existing]);
            } else {
              const acc = new this.api.platformAccessory(displayName, uuid);
              acc.context.processorKey = processorKey;
              new HomeWorksButtonAccessory(this, acc, client, device, button);
              pendingRegistrations.push(acc);
            }
          }
        }
      }

      for (const tc of timeclocksToExpose) {
        totalSelectedCount++;
        const uuid = this.api.hap.uuid.generate(`homeworks-qs:${processorKey}:timeclock:${tc.integrationId}`);
        this.activeUUIDs.add(uuid);
        const displayName = sanitizeHomeKitName(tc.name, `Timeclock ${tc.integrationId}`);
        const existing = this.accessories.find((a) => a.UUID === uuid);
        if (existing) {
          existing.displayName = displayName;
          existing.context.processorKey = processorKey;
          new HomeWorksTimeclockAccessory(this, existing, client, tc);
          this.api.updatePlatformAccessories([existing]);
        } else {
          const acc = new this.api.platformAccessory(displayName, uuid);
          acc.context.processorKey = processorKey;
          new HomeWorksTimeclockAccessory(this, acc, client, tc);
          pendingRegistrations.push(acc);
        }
      }

      for (const gd of garageDoors) {
        totalSelectedCount++;
        const uuid = this.api.hap.uuid.generate(
          `homeworks-qs:${processorKey}:garage:${gd.openOutputId}:${gd.closeOutputId}`,
        );
        this.activeUUIDs.add(uuid);
        const displayName = sanitizeHomeKitName(gd.name, 'Garage Door');
        const existing = this.accessories.find((a) => a.UUID === uuid);
        if (existing) {
          existing.displayName = displayName;
          existing.context.processorKey = processorKey;
          new HomeWorksGarageDoorAccessory(this, existing, client, gd);
          this.api.updatePlatformAccessories([existing]);
        } else {
          const acc = new this.api.platformAccessory(displayName, uuid);
          acc.context.processorKey = processorKey;
          new HomeWorksGarageDoorAccessory(this, acc, client, gd);
          pendingRegistrations.push(acc);
        }
      }

      this.log.info(
        `[${proc.name}] Selected ${outputsToExpose.length} outputs, ${devicesToExpose.length} keypads, ${timeclocksToExpose.length} timeclocks, ${garageDoors.length} garage doors (${totalSelectedCount} HomeKit accessories, mode=${keypadMode}).`,
      );
      if (totalSelectedCount > 149) {
        this.log.warn(
          `[${proc.name}] ${totalSelectedCount} accessories exceeds HomeKit's 149-accessory per-bridge limit. Disable "Expose Physical Keypads" or split floors using Include/Exclude Areas across separate Child Bridges.`,
        );
      }

      client.on('ready', () => {
        for (const output of outputsToExpose) {
          client.queryOutputLevel(output.integrationId);
        }
        for (const device of devicesToExpose) {
          for (const btn of device.buttons) {
            if (btn.ledComponentNumber !== undefined) {
              client.queryLedState(device.integrationId, btn.ledComponentNumber);
            }
          }
        }
        for (const tc of timeclocksToExpose) {
          client.queryTimeclockMode(tc.integrationId);
        }
        for (const gd of garageDoors) {
          if (
            gd.sensorMode === 'led' &&
            gd.sensorDeviceId !== undefined &&
            gd.sensorComponentNumber !== undefined
          ) {
            client.queryLedState(gd.sensorDeviceId, gd.sensorComponentNumber);
          }
        }
      });

      client.start();
    }

    // Only clean up stale accessories belonging to processors that loaded properly on this run
    // (or untagged legacy accessories when every configured processor loaded).
    const staleForCleanup = this.accessories.filter((acc) => {
      if (this.activeUUIDs.has(acc.UUID)) {
        return false;
      }
      const accProcKey = typeof acc.context?.processorKey === 'string' ? acc.context.processorKey : undefined;
      if (accProcKey) {
        return newlyLoadedKeys.has(accProcKey);
      }
      return !hasUnloadedProcessors && newlyLoadedKeys.size > 0;
    });
    if (staleForCleanup.length > 0 && newlyLoadedKeys.size > 0) {
      this.log.info(`Cleaning up ${staleForCleanup.length} stale HomeWorks QS accessory/accessories from cache.`);
      this.api.unregisterPlatformAccessories(PLUGIN_NAME, this.registeredPlatformName, staleForCleanup);
      for (const removed of staleForCleanup) {
        const idxInCache = this.accessories.indexOf(removed);
        if (idxInCache !== -1) {
          this.accessories.splice(idxInCache, 1);
        }
      }
    }

    if (pendingRegistrations.length > 0) {
      this.api.registerPlatformAccessories(PLUGIN_NAME, this.registeredPlatformName, pendingRegistrations);
      this.accessories.push(...pendingRegistrations);
    }

    if (retryNeeded && !this.isShutDown) {
      const delayMs = this.discoveryRetryDelayMs;
      this.discoveryRetryDelayMs = Math.min(60_000, this.discoveryRetryDelayMs * 2);
      this.log.warn(`Retrying DbXmlInfo.xml discovery for unreachable processor(s) in ${Math.round(delayMs / 1000)}s...`);
      this.discoveryRetryTimer = setTimeout(() => {
        this.discoveryRetryTimer = undefined;
        this.discoverDevices().catch((err) => {
          const msg = err instanceof Error ? err.message : String(err);
          this.log.error(`Unexpected error during discovery retry: ${msg}`);
        });
      }, delayMs);
      this.discoveryRetryTimer.unref();
    }
  }
}
