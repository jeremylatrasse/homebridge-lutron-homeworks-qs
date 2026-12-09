"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decodeXmlEntities = decodeXmlEntities;
exports.classifyOutputType = classifyOutputType;
exports.parseHomeWorksXml = parseHomeWorksXml;
const ENTITY_MAP = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'",
};
function decodeXmlEntities(value) {
    return value.replace(/&(amp|lt|gt|quot|apos);|&#(\d+);|&#x([0-9a-fA-F]+);/g, (m, named, dec, hex) => {
        if (named) {
            return ENTITY_MAP[`&${named};`] ?? m;
        }
        if (dec) {
            const code = parseInt(dec, 10);
            return Number.isFinite(code) ? String.fromCharCode(code) : m;
        }
        if (hex) {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) ? String.fromCharCode(code) : m;
        }
        return m;
    });
}
function parseAttributes(attrText) {
    const attrs = {};
    const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*"([^"]*)"/g;
    let m;
    while ((m = attrRe.exec(attrText)) !== null) {
        attrs[m[1]] = decodeXmlEntities(m[2]);
    }
    return attrs;
}
function classifyOutputType(outputType) {
    const t = outputType.trim().toUpperCase();
    if (t === 'SYSTEM_SHADE' || t.includes('SHADE') || t.includes('DRAPE')) {
        return 'shade';
    }
    if (t.includes('FAN')) {
        return 'fan';
    }
    if (t === 'CCO_PULSED') {
        return 'pulsed';
    }
    if (t.startsWith('NON_DIM') || t === 'RELAY_LIGHTING' || t === 'CCO_MAINTAINED') {
        return 'switch';
    }
    return 'dimmer';
}
/**
 * Parses Lutron HomeWorks QS `DbXmlInfo.xml` into structured Areas, Outputs, and Devices
 * (including Phantom Keypads & physical wall keypads with their Buttons and LEDs).
 */
function parseHomeWorksXml(xml) {
    const projectMatch = xml.match(/<ProjectName\b[^>]*>([^<]*)<\/ProjectName>/i);
    const projectName = projectMatch ? decodeXmlEntities(projectMatch[1].trim()) : 'HomeWorks QS';
    const areas = [];
    const outputs = [];
    const devices = [];
    const timeclocks = [];
    const areaStack = [];
    const deviceGroupStack = [];
    let currentDevice = null;
    let currentComponentNumber = null;
    let currentComponentType = null;
    let currentTimeclock = null;
    const seenOutputIds = new Set();
    const seenDeviceIds = new Set();
    const seenTimeclockIds = new Set();
    // Scan XML tags sequentially (ignoring comments)
    const stripped = xml.replace(/<!--[\s\S]*?-->/g, '');
    const tagRe = /<(\/?)([A-Za-z_][\w:.-]*)([^>]*?)(\/?)>/g;
    let match;
    while ((match = tagRe.exec(stripped)) !== null) {
        const isClosing = match[1] === '/';
        const tagName = match[2];
        const attrText = match[3];
        const isSelfClosing = match[4] === '/';
        if (isClosing) {
            if (tagName === 'Area') {
                areaStack.pop();
            }
            else if (tagName === 'DeviceGroup') {
                deviceGroupStack.pop();
            }
            else if (tagName === 'Timeclock') {
                if (currentTimeclock) {
                    if (!seenTimeclockIds.has(currentTimeclock.integrationId)) {
                        seenTimeclockIds.add(currentTimeclock.integrationId);
                        timeclocks.push(currentTimeclock);
                    }
                    currentTimeclock = null;
                }
            }
            else if (tagName === 'Device') {
                if (currentDevice) {
                    // Pair LEDs with buttons when ComponentNumbers match 1:1 or +80 offset (QS convention)
                    for (const btn of currentDevice.buttons) {
                        if (currentDevice.ledComponents.includes(btn.componentNumber)) {
                            btn.ledComponentNumber = btn.componentNumber;
                        }
                        else if (currentDevice.ledComponents.includes(btn.componentNumber + 80)) {
                            btn.ledComponentNumber = btn.componentNumber + 80;
                        }
                    }
                    if (currentDevice.integrationId > 0 && !seenDeviceIds.has(currentDevice.integrationId)) {
                        seenDeviceIds.add(currentDevice.integrationId);
                        devices.push(currentDevice);
                    }
                    currentDevice = null;
                }
            }
            else if (tagName === 'Component') {
                currentComponentNumber = null;
                currentComponentType = null;
            }
            continue;
        }
        const attrs = parseAttributes(attrText);
        if (tagName === 'Area') {
            const areaName = (attrs.Name || 'Area').trim();
            const integrationId = parseInt(attrs.IntegrationID || '0', 10) || 0;
            const occupancyGroupId = parseInt(attrs.OccupancyGroupAssignedToID || '0', 10) || 0;
            const path = [...areaStack.map((a) => a.name), areaName].join(' / ');
            areas.push({ integrationId, name: areaName, path, occupancyGroupId });
            if (!isSelfClosing) {
                areaStack.push({ name: areaName, integrationId, occupancyGroupId });
            }
            continue;
        }
        if (tagName === 'DeviceGroup') {
            const groupName = (attrs.Name || '').trim();
            if (!isSelfClosing) {
                deviceGroupStack.push(groupName);
            }
            continue;
        }
        if (tagName === 'Output') {
            const integrationId = parseInt(attrs.IntegrationID || '0', 10);
            if (!Number.isFinite(integrationId) || integrationId <= 0 || seenOutputIds.has(integrationId)) {
                continue;
            }
            seenOutputIds.add(integrationId);
            const currentArea = areaStack[areaStack.length - 1];
            const areaName = currentArea?.name || 'HomeWorks';
            const areaPath = areaStack.map((a) => a.name).join(' / ') || areaName;
            const outputType = (attrs.OutputType || 'AUTO_DETECT').trim();
            outputs.push({
                integrationId,
                name: (attrs.Name || `Output ${integrationId}`).trim(),
                outputType,
                category: classifyOutputType(outputType),
                areaName,
                areaPath,
                areaIntegrationId: currentArea?.integrationId || 0,
            });
            continue;
        }
        if (tagName === 'Device') {
            const integrationId = parseInt(attrs.IntegrationID || '0', 10) || 0;
            const currentArea = areaStack[areaStack.length - 1];
            const areaName = currentArea?.name || 'HomeWorks';
            const areaPath = areaStack.map((a) => a.name).join(' / ') || areaName;
            const deviceType = attrs.DeviceType ?? '';
            const serialNumber = (attrs.SerialNumber || '').trim();
            const deviceGroup = deviceGroupStack[deviceGroupStack.length - 1] || '';
            const isPhantom = /\bphantom/i.test(areaPath) ||
                /\bphantom/i.test(deviceGroup) ||
                serialNumber === '0' ||
                deviceType.trim() === '';
            const dev = {
                integrationId,
                name: (attrs.Name || `Device ${integrationId}`).trim(),
                deviceType: deviceType.trim() || 'PHANTOM',
                serialNumber,
                deviceGroup,
                areaName,
                areaPath,
                areaIntegrationId: currentArea?.integrationId || 0,
                isPhantom,
                buttons: [],
                ledComponents: [],
            };
            if (isSelfClosing) {
                if (dev.integrationId > 0 && !seenDeviceIds.has(dev.integrationId)) {
                    seenDeviceIds.add(dev.integrationId);
                    devices.push(dev);
                }
            }
            else {
                currentDevice = dev;
            }
            continue;
        }
        if (tagName === 'Component' && currentDevice) {
            const compNum = parseInt(attrs.ComponentNumber || '0', 10);
            const compType = (attrs.ComponentType || '').trim().toUpperCase();
            if (compType === 'LED' && Number.isFinite(compNum) && compNum > 0) {
                currentDevice.ledComponents.push(compNum);
            }
            if (!isSelfClosing) {
                currentComponentNumber = Number.isFinite(compNum) && compNum > 0 ? compNum : null;
                currentComponentType = compType;
            }
            continue;
        }
        if (tagName === 'Button' && currentDevice && currentComponentType === 'BUTTON' && currentComponentNumber !== null) {
            const name = (attrs.Name || `Button ${currentComponentNumber}`).trim();
            const engraving = (attrs.Engraving || '').trim();
            const displayName = engraving || name;
            const buttonType = (attrs.ButtonType || 'SingleAction').trim();
            const ledLogic = parseInt(attrs.LedLogic || '0', 10) || 0;
            currentDevice.buttons.push({
                componentNumber: currentComponentNumber,
                name,
                engraving,
                displayName,
                buttonType,
                ledLogic,
            });
            continue;
        }
        if (tagName === 'Timeclock') {
            const integrationId = parseInt(attrs.IntegrationID || '0', 10);
            const tc = {
                integrationId: Number.isFinite(integrationId) ? integrationId : 0,
                name: (attrs.Name || `Timeclock ${integrationId}`).trim(),
                type: parseInt(attrs.Type || '0', 10) || 0,
                modes: [],
                events: [],
            };
            if (isSelfClosing) {
                if (!seenTimeclockIds.has(tc.integrationId)) {
                    seenTimeclockIds.add(tc.integrationId);
                    timeclocks.push(tc);
                }
            }
            else {
                currentTimeclock = tc;
            }
            continue;
        }
        if (tagName === 'TimeclockMode' && currentTimeclock) {
            currentTimeclock.modes.push({
                name: (attrs.Name || '').trim(),
                index: parseInt(attrs.Index || '0', 10) || 0,
                type: parseInt(attrs.Type || '0', 10) || 0,
            });
            continue;
        }
        if (tagName === 'TimeClockEvent' && currentTimeclock) {
            currentTimeclock.events.push({
                name: (attrs.Name || 'Event').trim(),
                eventNumber: parseInt(attrs.EventNumber || '0', 10) || 0,
                type: (attrs.Type || '').trim(),
                time: (attrs.Time || '').trim(),
                variableEvent: (attrs.VariableEvent || '').trim(),
                scheduleType: (attrs.ScheduleType || '').trim(),
                days: (attrs.Days || '').trim(),
                mode: (attrs.Mode || '').trim(),
            });
        }
    }
    return {
        projectName,
        areas,
        outputs,
        devices,
        timeclocks,
    };
}
//# sourceMappingURL=xmlParser.js.map