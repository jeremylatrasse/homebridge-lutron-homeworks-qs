import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readdirSync, readFileSync } from 'node:fs';
import * as http from 'node:http';
import * as net from 'node:net';
import {
  fetchHomeWorksDatabase,
  HomeWorksLipClient,
  validateHomeWorksHost,
} from './dist/lipClient.js';
import {
  buildOutputDisplayName,
  formatAreaPrefix,
  HomeWorksQsPlatform,
  normalizePlatformConfig,
  shouldIncludeArea,
} from './dist/platform.js';
import {
  HomeWorksKeypadGroupedAccessory,
  HomeWorksTimeclockAccessory,
  sanitizeHomeKitName,
} from './dist/platformAccessory.js';
import { PLATFORM_NAME, PLUGIN_NAME } from './dist/settings.js';
import { classifyOutputType, parseHomeWorksXml } from './dist/xmlParser.js';

const silentLog = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};

console.log('Running homebridge-lutron-homeworks-qs test suite...');

// 1. Host validation
assert.strictEqual(validateHomeWorksHost('172.16.1.81').valid, true);
assert.strictEqual(validateHomeWorksHost('172.16.81').valid, false);
assert.strictEqual(validateHomeWorksHost('').valid, false);
assert.strictEqual(validateHomeWorksHost('lutron.local').valid, true);
console.log('  ✓ Host validation');

// 2. Output classification & XML parsing (including Phantom keypads & LEDs)
assert.strictEqual(classifyOutputType('INC'), 'dimmer');
assert.strictEqual(classifyOutputType('NON_DIM_MLV'), 'switch');
assert.strictEqual(classifyOutputType('EXHAUST_FAN_TYPE'), 'fan');
assert.strictEqual(classifyOutputType('SYSTEM_SHADE'), 'shade');
assert.strictEqual(classifyOutputType('CCO_PULSED'), 'pulsed');

const sampleXml = `<?xml version="1.0" encoding="UTF-8" ?>
<Project>
  <ProjectName>Test Residence</ProjectName>
  <Areas>
    <Area Name="Floor 001" IntegrationID="0" OccupancyGroupAssignedToID="0">
      <Outputs>
        <Output Name="Kitchen &amp; Bar" IntegrationID="10" OutputType="INC" />
        <Output Name="Master Shade" IntegrationID="11" OutputType="SYSTEM_SHADE" />
        <Output Name="Bath Fan" IntegrationID="12" OutputType="EXHAUST_FAN_TYPE" />
      </Outputs>
      <Areas>
        <Area Name="Phantoms" IntegrationID="235" OccupancyGroupAssignedToID="0">
          <DeviceGroups>
            <DeviceGroup Name="Window Controls">
              <Devices>
                <Device Name="CSD 001" IntegrationID="91" DeviceType="SEETOUCH_TABLETOP_KEYPAD" SerialNumber="0">
                  <Components>
                    <Component ComponentNumber="1" ComponentType="BUTTON">
                      <Button Name="Button 1" Engraving="Kitchen Shades" ButtonType="SingleAction" LedLogic="11" />
                    </Component>
                    <Component ComponentNumber="81" ComponentType="LED" />
                  </Components>
                </Device>
                <Device Name="Blank Phantom" IntegrationID="195" DeviceType=" " SerialNumber="0">
                  <Components>
                    <Component ComponentNumber="1" ComponentType="BUTTON">
                      <Button Name="Button 1" Engraving="Camelia Open" ButtonType="SingleAction" LedLogic="11" />
                    </Component>
                  </Components>
                </Device>
              </Devices>
            </DeviceGroup>
          </DeviceGroups>
        </Area>
      </Areas>
    </Area>
  </Areas>
  <Timeclocks>
    <Timeclock Name="Exterior" UUID="36" IntegrationID="3" Type="0">
      <TimeclockModes>
        <TimeclockMode Name="Away" Index="0" Type="2" />
        <TimeclockMode Name="Suspend" Index="1" Type="4" />
        <TimeclockMode Name="Alternate" Index="2" Type="3" />
        <TimeclockMode Name="Normal" Index="3" Type="1" />
      </TimeclockModes>
      <TimeClockEvents>
        <TimeClockEvent Name="Street Numbers On" Type="Variable" VariableEvent="Sunset" EventNumber="1" ScheduleType="Weekly" Days="Sunday,Monday" Mode="Normal" />
      </TimeClockEvents>
    </Timeclock>
  </Timeclocks>
</Project>`;

const parsed = parseHomeWorksXml(sampleXml);
assert.strictEqual(parsed.projectName, 'Test Residence');
assert.strictEqual(parsed.areas.length, 2);
assert.strictEqual(parsed.outputs.length, 3);
assert.strictEqual(parsed.outputs[0].name, 'Kitchen & Bar');
assert.strictEqual(parsed.outputs[0].category, 'dimmer');
assert.strictEqual(parsed.outputs[1].category, 'shade');
assert.strictEqual(parsed.outputs[2].category, 'fan');

assert.strictEqual(parsed.devices.length, 2);
assert.strictEqual(parsed.devices[0].isPhantom, true);
assert.strictEqual(parsed.devices[0].buttons[0].displayName, 'Kitchen Shades');
assert.strictEqual(parsed.devices[0].buttons[0].ledComponentNumber, 81);
assert.strictEqual(parsed.devices[1].isPhantom, true);
assert.strictEqual(parsed.devices[1].deviceType, 'PHANTOM');
assert.strictEqual(parsed.devices[1].buttons[0].displayName, 'Camelia Open');
assert.strictEqual(parsed.devices[1].buttons[0].ledComponentNumber, undefined);
assert.strictEqual(parsed.timeclocks.length, 1);
assert.strictEqual(parsed.timeclocks[0].name, 'Exterior');
assert.strictEqual(parsed.timeclocks[0].integrationId, 3);
assert.strictEqual(parsed.timeclocks[0].events.length, 1);
assert.strictEqual(parsed.timeclocks[0].events[0].variableEvent, 'Sunset');
console.log('  ✓ DbXmlInfo.xml parser (Areas, Outputs, Phantom Keypads, LEDs & Timeclocks)');

// 3. Area filter & sanitization
assert.strictEqual(shouldIncludeArea('Floor 001 / Phantoms', ['Phantoms'], []), true);
assert.strictEqual(shouldIncludeArea('Floor 001 / Garage', ['Phantoms'], []), false);
assert.strictEqual(shouldIncludeArea('Floor 001 / Guest', [], ['Guest']), false);
assert.strictEqual(sanitizeHomeKitName('Kitchen + Bar (Main)'), 'Kitchen and Bar Main');
assert.strictEqual(formatAreaPrefix('303 Master Bath'), 'Master Bath');
assert.strictEqual(
  buildOutputDisplayName(
    {
      integrationId: 132,
      name: 'Exhaust Fan',
      outputType: 'NON_DIM_MLV',
      category: 'switch',
      areaName: '303 Master Bath',
      areaPath: 'Floor 001 / 2: Upper floor / 303 Master Bath',
      areaIntegrationId: 303,
    },
    true,
  ),
  'Master Bath Exhaust Fan',
);
assert.strictEqual(
  buildOutputDisplayName(
    {
      integrationId: 132,
      name: 'Exhaust Fan',
      outputType: 'NON_DIM_MLV',
      category: 'switch',
      areaName: '303 Master Bath',
      areaPath: 'Floor 001 / 2: Upper floor / 303 Master Bath',
      areaIntegrationId: 303,
    },
    true,
    { integrationId: 132, customName: 'Primary Bath Fan' },
  ),
  'Primary Bath Fan',
);
console.log('  ✓ Area filtering, room prefixing & HomeKit name sanitization');

// 4. Mock LIP Telnet server test
const rxCommands = [];
const mockServer = net.createServer((socket) => {
  socket.write('login: ');
  let stage = 0;
  let buf = '';
  socket.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    if (stage === 0 && buf.includes('\n')) {
      stage = 1;
      buf = '';
      socket.write('password: ');
    } else if (stage === 1 && buf.includes('\n')) {
      stage = 2;
      buf = '';
      socket.write('QNET> ');
    } else if (stage === 2) {
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const cmd = line.trim();
        if (!cmd) continue;
        rxCommands.push(cmd);
        if (cmd === '?OUTPUT,10,1') {
          socket.write('~OUTPUT,10,1,75.00\r\n');
        } else if (cmd === '#DEVICE,91,1,3') {
          socket.write('~DEVICE,91,81,9,1\r\n');
        }
      }
    }
  });
});

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
const mockPort = mockServer.address().port;
const lipClient = new HomeWorksLipClient({ host: '127.0.0.1', port: mockPort }, silentLog);

try {
  await new Promise((resolve) => {
    lipClient.once('ready', resolve);
    lipClient.start();
  });

  lipClient.queryOutputLevel(10);
  lipClient.triggerButton(91, 1);
  await new Promise((resolve) => setTimeout(resolve, 200));

  assert.strictEqual(lipClient.outputLevels.get(10), 75);
  assert.strictEqual(lipClient.ledStates.get('91:81'), 1);
  assert.ok(rxCommands.includes('#DEVICE,91,1,3'));
  assert.ok(rxCommands.includes('#DEVICE,91,1,4'));
} finally {
  lipClient.stop();
  await new Promise((resolve) => mockServer.close(resolve));
}
console.log('  ✓ Mock LIP Telnet login, output query & Phantom button press/release/LED');

// 5. Homebridge 2.5.1 & Node 26 compatibility checks
{
  const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));
  assert.deepStrictEqual(pkg.dependencies, {});
  assert.ok(pkg.keywords.includes('homebridge-plugin'));
  assert.ok(pkg.keywords.includes('supports-hap'));
  assert.ok(pkg.engines.node.includes('^26.0.0'));
  assert.ok(pkg.engines.homebridge.includes('^2.0.0'));

  const distFiles = readdirSync(new URL('./dist/', import.meta.url)).filter((f) => f.endsWith('.js'));
  assert.ok(distFiles.length > 0);
  for (const file of distFiles) {
    const content = readFileSync(new URL(`./dist/${file}`, import.meta.url), 'utf8');
    assert.strictEqual(/require\(['"]homebridge['"]\)|from\s+['"]homebridge['"]/.test(content), false);
  }

  const entryMod = await import('./dist/index.js');
  let registered = null;
  entryMod.default({
    registerPlatform: (pluginId, platformName, ctor) => {
      registered = { pluginId, platformName, ctor };
    },
  });
  assert.strictEqual(registered?.pluginId, PLUGIN_NAME);
  assert.strictEqual(registered?.platformName, PLATFORM_NAME);
  assert.strictEqual(registered?.ctor, HomeWorksQsPlatform);

  const normalized = normalizePlatformConfig({
    platform: 'HomeWorksQS',
    processors: [{ host: '172.16.1.81', backupHost: '172.16.1.82' }],
  });
  assert.strictEqual(normalized.processors.length, 1);
  assert.strictEqual(normalized.processors[0].exposePhantomButtons, true);
  assert.strictEqual(normalized.processors[0].backupHost, '172.16.1.82');
  assert.strictEqual(normalized.processors[0].keypadAccessoryMode, 'grouped');

  // Verify grouped keypad accessory creates 1 accessory with Switch services per button + LED sync
  const groupedServices = [];
  const fakeChar = () => ({ onGet() { return this; }, onSet() { return this; } });
  const makeFakeSvc = (name, subtype) => {
    const values = new Map();
    return {
      displayName: name,
      subtype,
      setCharacteristic(k, v) { values.set(k, v); return this; },
      updateCharacteristic(k, v) { values.set(k, v); return this; },
      getCharacteristic() { return fakeChar(); },
      addOptionalCharacteristic() { return this; },
      testCharacteristic() { return true; },
      _values: values,
    };
  };
  const groupedAcc = {
    services: [],
    getService: () => makeFakeSvc('Info', 'info'),
    getServiceById: (_t, st) => groupedServices.find((s) => s.subtype === st),
    addService: (_t, n, st) => {
      const s = makeFakeSvc(n, st);
      groupedServices.push(s);
      return s;
    },
    removeService: () => {},
  };
  const testLip = new HomeWorksLipClient({ host: '127.0.0.1', backupHost: '127.0.0.2' }, silentLog);
  new HomeWorksKeypadGroupedAccessory(
    { Service: { AccessoryInformation: 'Info', Switch: 'Switch' }, Characteristic: { Name: 'Name', ConfiguredName: 'ConfiguredName', Manufacturer: 'Manufacturer', Model: 'Model', SerialNumber: 'SerialNumber', FirmwareRevision: 'FirmwareRevision', On: 'On' } },
    groupedAcc,
    testLip,
    parsed.devices[0],
  );
  assert.strictEqual(groupedServices.length, 1);
  assert.strictEqual(groupedServices[0].subtype, 'btn-1');
  testLip.emit('ledState', 91, 81, 1);
  assert.strictEqual(groupedServices[0]._values.get('On'), true);

  // Verify Timeclock accessory toggles Normal (index 3) / Suspend (index 1)
  const tcSvc = makeFakeSvc('Exterior', 'tc');
  const tcAcc = {
    services: [tcSvc],
    getService: (t) => (t === 'Info' ? makeFakeSvc('Info', 'info') : tcSvc),
    addService: () => tcSvc,
  };
  new HomeWorksTimeclockAccessory(
    { api: { hap: { Service: { AccessoryInformation: 'Info', Switch: 'Switch' }, Characteristic: { Name: 'Name', Manufacturer: 'Manufacturer', Model: 'Model', SerialNumber: 'SerialNumber', FirmwareRevision: 'FirmwareRevision', On: 'On' } } } },
    tcAcc,
    testLip,
    parsed.timeclocks[0],
  );
  testLip.emit('timeclockMode', 3, 1); // Suspend
  assert.strictEqual(tcSvc._values.get('On'), false);
  testLip.emit('timeclockMode', 3, 3); // Normal
  assert.strictEqual(tcSvc._values.get('On'), true);
  testLip.stop();

  const hapWarnings = [];
  const p = new HomeWorksQsPlatform(
    { ...silentLog, warn: (m) => hapWarnings.push(m) },
    { platform: 'HomeWorksQS', processors: [{ host: '172.16.1.81' }] },
    Object.assign(new EventEmitter(), {
      hap: { Service: {}, Characteristic: {}, uuid: { generate: (s) => s } },
      isHapEnabled: () => false,
    }),
  );
  await p.discoverDevices();
  assert.ok(hapWarnings.some((w) => w.includes('HAP is disabled')));
}
console.log('  ✓ Homebridge 2.5.1 & Node 26 compatibility checks');

// 6. Command queue TTL, mid-stream HTTP abort, and multi-processor partial failure cleanup
{
  // 6a. Command queue drops expired commands while offline and rejects promise
  const receivedAfterReconnect = [];
  const unusedServer = net.createServer();
  await new Promise((resolve) => unusedServer.listen(0, '127.0.0.1', resolve));
  const deadPort = unusedServer.address().port;
  await new Promise((resolve) => unusedServer.close(resolve));

  const offlineLip = new HomeWorksLipClient(
    { host: '127.0.0.1', port: deadPort, reconnectInterval: 60, connectTimeoutMs: 500 },
    silentLog,
  );
  await assert.rejects(
    offlineLip.sendRaw('#OUTPUT,10,1,100', { ttlMs: 80 }),
    /timed out/i,
  );

  const lateServer = net.createServer((socket) => {
    socket.write('login: ');
    let buf = '';
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (buf.includes('lutron\r\n') && !buf.includes('LOGIN_SENT')) {
        buf += 'LOGIN_SENT';
        socket.write('password: ');
        return;
      }
      if (buf.includes('LOGIN_SENT') && buf.split('lutron\r\n').length >= 3) {
        if (!buf.includes('PROMPT_SENT')) {
          buf += 'PROMPT_SENT';
          // Delay QNET> prompt so a 40ms TTL command expires deterministically before ready
          setTimeout(() => {
            if (!socket.destroyed) {
              socket.write('QNET> ');
            }
          }, 120);
        } else {
          receivedAfterReconnect.push(chunk.toString('utf8'));
        }
      }
    });
  });
  await new Promise((resolve) => lateServer.listen(0, '127.0.0.1', resolve));
  const latePort = lateServer.address().port;
  const lateLip = new HomeWorksLipClient(
    { host: '127.0.0.1', port: latePort, reconnectInterval: 1 },
    silentLog,
  );
  await assert.rejects(lateLip.sendRaw('#OUTPUT,99,1,100', { ttlMs: 40 }), /timed out|expired/i);
  await new Promise((resolve) => lateLip.once('ready', resolve));
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.strictEqual(receivedAfterReconnect.join('').includes('#OUTPUT,99,1,100'), false);
  lateLip.stop();
  offlineLip.stop();
  await new Promise((resolve) => lateServer.close(resolve));

  // 6b. fetchHomeWorksDatabase rejects when HTTP response aborts mid-download
  const abortServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    res.write('<Project><Areas>');
    setTimeout(() => res.destroy(), 20);
  });
  await new Promise((resolve) => abortServer.listen(0, '127.0.0.1', resolve));
  const abortPort = abortServer.address().port;
  await assert.rejects(
    fetchHomeWorksDatabase({ host: '127.0.0.1', httpPort: abortPort, timeoutMs: 2000 }),
    /aborted|closed|ECONNRESET|socket hang up/i,
  );
  await new Promise((resolve) => abortServer.close(resolve));

  // 6c. Multi-processor partial failure only cleans up accessories for loaded processors
  const dbXml = `<?xml version="1.0"?>
    <Project ProjectName="Test">
      <Areas>
        <Area Name="Kitchen" IntegrationID="1">
          <Outputs><Output Name="Island" IntegrationID="101" OutputType="INC" /></Outputs>
        </Area>
      </Areas>
    </Project>`;
  const okHttpServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    res.end(dbXml);
  });
  await new Promise((resolve) => okHttpServer.listen(0, '127.0.0.1', resolve));
  const okHttpPort = okHttpServer.address().port;

  const unregistered = [];
  const registered = [];
  const mockApi = Object.assign(new EventEmitter(), {
    hap: {
      Service: { Lightbulb: class {}, Switch: class {}, AccessoryInformation: class {} },
      Characteristic: {
        Name: 'Name', ConfiguredName: 'ConfiguredName', Manufacturer: 'Manufacturer',
        Model: 'Model', SerialNumber: 'SerialNumber', FirmwareRevision: 'FirmwareRevision',
        On: 'On', Brightness: 'Brightness',
      },
      HapStatusError: class extends Error {},
      HAPStatus: { SERVICE_COMMUNICATION_FAILURE: -70402 },
      uuid: { generate: (s) => s },
    },
    platformAccessory: class {
      constructor(displayName, UUID) {
        this.displayName = displayName;
        this.UUID = UUID;
        this.context = {};
        this._services = new Map();
        this.addService(mockApi.hap.Service.AccessoryInformation, displayName);
      }
      getService(t) { return this._services.get(t); }
      addService(t, name) {
        const svc = {
          _vals: new Map(),
          setCharacteristic(k, v) { this._vals.set(k, v); return this; },
          updateCharacteristic(k, v) { this._vals.set(k, v); return this; },
          testCharacteristic() { return true; },
          addOptionalCharacteristic() {},
          getCharacteristic() { return { onGet() { return this; }, onSet() { return this; }, setProps() { return this; } }; },
        };
        this._services.set(t, svc);
        return svc;
      }
    },
    updatePlatformAccessories: () => {},
    registerPlatformAccessories: (_p, _n, accs) => registered.push(...accs),
    unregisterPlatformAccessories: (_p, _n, accs) => unregistered.push(...accs),
    isHapEnabled: () => true,
    isHapExternalsOnly: () => false,
  });

  const platform = new HomeWorksQsPlatform(
    silentLog,
    {
      platform: 'HomeWorksQS',
      processors: [
        { name: 'Proc1', host: '127.0.0.1', httpPort: okHttpPort, port: deadPort },
        { name: 'Proc2', host: '127.0.0.2', httpPort: deadPort, port: deadPort },
      ],
    },
    mockApi,
  );
  // Pre-seed one stale accessory for Proc1 (loaded) and one cached accessory for Proc2 (unreachable)
  const proc1Stale = new mockApi.platformAccessory('Old Proc1 Light', 'homeworks-qs:127.0.0.1:output:999');
  proc1Stale.context.processorKey = '127.0.0.1';
  const proc2Cached = new mockApi.platformAccessory('Proc2 Light', 'homeworks-qs:127.0.0.2:output:201');
  proc2Cached.context.processorKey = '127.0.0.2';
  platform.configureAccessory(proc1Stale);
  platform.configureAccessory(proc2Cached);

  await platform.discoverDevices();
  assert.strictEqual(unregistered.some((a) => a.UUID === proc1Stale.UUID), true, 'Proc1 stale accessory should be cleaned up');
  assert.strictEqual(unregistered.some((a) => a.UUID === proc2Cached.UUID), false, 'Proc2 cached accessory must NOT be removed when Proc2 fails');
  assert.strictEqual(registered.some((a) => a.UUID === 'homeworks-qs:127.0.0.1:output:101'), true);

  mockApi.emit('shutdown');
  await new Promise((resolve) => okHttpServer.close(resolve));
}
console.log('  ✓ Command queue TTL, mid-stream HTTP abort & partial-failure cleanup');

// 7. Status queries (?OUTPUT, ?DEVICE, ?TIMECLOCK) are exempt from sendRaw TTL
{
  const queryTx = [];
  const queryServer = net.createServer((socket) => {
    socket.write('login: ');
    let buf = '';
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (buf.includes('lutron\r\n') && !buf.includes('LOGIN_SENT')) {
        buf += 'LOGIN_SENT';
        socket.write('password: ');
        return;
      }
      if (buf.includes('LOGIN_SENT') && buf.split('lutron\r\n').length >= 3) {
        if (!buf.includes('PROMPT_SENT')) {
          buf += 'PROMPT_SENT';
          setTimeout(() => {
            if (!socket.destroyed) {
              socket.write('QNET> ');
            }
          }, 120);
        } else {
          queryTx.push(chunk.toString('utf8'));
        }
      }
    });
  });
  await new Promise((resolve) => queryServer.listen(0, '127.0.0.1', resolve));
  const queryPort = queryServer.address().port;

  const queryLip = new HomeWorksLipClient(
    { host: '127.0.0.1', port: queryPort, reconnectInterval: 1 },
    silentLog,
  );
  const q1 = queryLip.sendRaw('?OUTPUT,10,1');
  const q2 = queryLip.sendRaw('?DEVICE,20,1,9');
  const q3 = queryLip.sendRaw('?TIMECLOCK,30,1');
  const cmdTimeout = assert.rejects(queryLip.sendRaw('#OUTPUT,10,1,100', { ttlMs: 40 }), /timed out/i);

  await Promise.all([q1, q2, q3, cmdTimeout]);
  await new Promise((resolve) => setTimeout(resolve, 60));
  const combined = queryTx.join('');
  assert.ok(combined.includes('?OUTPUT,10,1'));
  assert.ok(combined.includes('?DEVICE,20,1,9'));
  assert.ok(combined.includes('?TIMECLOCK,30,1'));
  assert.strictEqual(combined.includes('#OUTPUT,10,1,100'), false);

  queryLip.stop();
  await new Promise((resolve) => queryServer.close(resolve));
}
console.log('  ✓ Status queries exempt from sendRaw TTL');

console.log('✅ All homebridge-lutron-homeworks-qs tests passed!');
