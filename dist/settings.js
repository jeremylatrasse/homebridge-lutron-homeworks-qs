"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PLUGIN_VERSION = exports.HOMEWORKS_DEFAULT_HTTP_PORT = exports.HOMEWORKS_DEFAULT_PORT = exports.PLUGIN_NAME = exports.PLATFORM_NAME = void 0;
exports.loadPluginVersion = loadPluginVersion;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
exports.PLATFORM_NAME = 'HomeWorksQS';
exports.PLUGIN_NAME = 'homebridge-lutron-homeworks-qs';
exports.HOMEWORKS_DEFAULT_PORT = 23;
exports.HOMEWORKS_DEFAULT_HTTP_PORT = 80;
function loadPluginVersion() {
    try {
        const pkgPath = (0, node_path_1.join)(__dirname, '..', 'package.json');
        const pkg = JSON.parse((0, node_fs_1.readFileSync)(pkgPath, 'utf8'));
        return pkg.version || '1.0.0';
    }
    catch {
        return '1.0.0';
    }
}
exports.PLUGIN_VERSION = loadPluginVersion();
//# sourceMappingURL=settings.js.map