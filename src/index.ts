import type { API } from 'homebridge';

import { PLATFORM_NAME, PLUGIN_NAME } from './settings';
import { HomeWorksQsPlatform } from './platform';

/**
 * Entry point for Homebridge to load the plugin.
 */
const init = (api: API): void => {
  api.registerPlatform(PLUGIN_NAME, PLATFORM_NAME, HomeWorksQsPlatform);
};

export = init;
