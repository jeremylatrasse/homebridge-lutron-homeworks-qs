export type OutputCategory = 'dimmer' | 'switch' | 'fan' | 'shade' | 'pulsed';
export interface HomeWorksOutput {
    integrationId: number;
    name: string;
    outputType: string;
    category: OutputCategory;
    areaName: string;
    areaPath: string;
    areaIntegrationId: number;
}
export interface HomeWorksButton {
    componentNumber: number;
    name: string;
    engraving: string;
    displayName: string;
    buttonType: string;
    ledLogic: number;
    ledComponentNumber?: number;
}
export interface HomeWorksDevice {
    integrationId: number;
    name: string;
    deviceType: string;
    serialNumber: string;
    deviceGroup: string;
    areaName: string;
    areaPath: string;
    areaIntegrationId: number;
    isPhantom: boolean;
    buttons: HomeWorksButton[];
    ledComponents: number[];
}
export interface HomeWorksAreaSummary {
    integrationId: number;
    name: string;
    path: string;
    occupancyGroupId: number;
}
export interface HomeWorksTimeclockMode {
    name: string;
    index: number;
    type: number;
}
export interface HomeWorksTimeclockEvent {
    name: string;
    eventNumber: number;
    type: string;
    time: string;
    variableEvent: string;
    scheduleType: string;
    days: string;
    mode: string;
}
export interface HomeWorksTimeclock {
    integrationId: number;
    name: string;
    type: number;
    modes: HomeWorksTimeclockMode[];
    events: HomeWorksTimeclockEvent[];
}
export interface ParsedHomeWorksDatabase {
    projectName: string;
    areas: HomeWorksAreaSummary[];
    outputs: HomeWorksOutput[];
    devices: HomeWorksDevice[];
    timeclocks: HomeWorksTimeclock[];
}
export declare function decodeXmlEntities(value: string): string;
export declare function classifyOutputType(outputType: string): OutputCategory;
/**
 * Parses Lutron HomeWorks QS `DbXmlInfo.xml` into structured Areas, Outputs, and Devices
 * (including Phantom Keypads & physical wall keypads with their Buttons and LEDs).
 */
export declare function parseHomeWorksXml(xml: string): ParsedHomeWorksDatabase;
