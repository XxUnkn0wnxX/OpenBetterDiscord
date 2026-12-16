import {expect, mock, test} from "bun:test";
import type {Theme} from "@modules/thememanager";
import {parseThemeSettings} from "@modules/themes/settings";
import {themeHasSettings} from "@modules/themes/panel";
import Route from "../../../src/betterdiscord/stores/addonsettings";
const warnings: string[] = []; const pages: string[] = [];
mock.module("@common/i18n", () => ({t: (key: string) => key}));
mock.module("@stores/toasts", () => ({"default": {warning: (s: string) => warnings.push(s)}}));
mock.module("@ui/settings", () => ({"default": {openSettingsPage: (s: string) => {expect(s).toBe(`${Route.request?.prefix}s`); pages.push(s);}}}));
const {default: AddonAPI} = await import("../../../src/betterdiscord/api/addonapi");
test("missing, disabled libraries and absent panels never evaluate; enabled resolves aliases", () => {
    let calls = 0; let enabled = false;
    const addon = {fileContent: "getSettingsPanel", id: "id", filename: "file.plugin.js", name: "Name", instance: {getSettingsPanel() {calls++;}}};
    const manager = {prefix: "plugin", hasSettings: () => true, resolveAddon: (id: string) => [addon.id, addon.filename, addon.name].includes(id) ? addon : undefined, isEnabled: () => enabled};
    const api = new AddonAPI(manager as any);
    expect(api.openSettings("missing")).toBe(false);
    for (const name of ["Name", "BDFDB", "ZeresPluginLibrary"]) {
        addon.name = name;
        expect(api.openSettings(name)).toBe(false);
    }
    expect(calls).toBe(0); expect(pages).toHaveLength(0);
    enabled = true; const panel = addon.instance.getSettingsPanel; (addon.instance as any).getSettingsPanel = undefined;
    expect(api.openSettings("id")).toBe(false);
    const instance = addon.instance;
    (addon as any).instance = undefined;
    expect(api.openSettings("id")).toBe(false);
    addon.instance = instance;
    addon.instance.getSettingsPanel = panel;
    expect(api.openSettings("file.plugin.js")).toBe(true);
    expect(Route.id).toBe("id"); expect(pages).toEqual(["plugins"]); expect(calls).toBe(0);
    expect(warnings).toEqual(["Addons.isDisabled", "Addons.isDisabled", "Addons.isDisabled", "Addons.noSettings", "Addons.noSettings"]);
});

test("theme metadata and route use ID or filename, with explicit disabled and empty outcomes", () => {
    Route.close();
    warnings.length = pages.length = 0;
    const css = ["--z", "--a"].map(name => `@property ${name} {syntax:"<color>"; inherits:true; initial-value:red; name:"${name}";}`).join("\n");
    const theme: Theme = {
        id: "Night",
        filename: "night.theme.css",
        name: "Night",
        css,
        properties: parseThemeSettings(css).settings,
        author: "Author",
        description: "Description",
        version: "1.0.0",
        added: 1,
        modified: 1,
        size: 1,
        slug: "night",
        format: "jsdoc"
    };
    let enabled = false;
    const manager = {
        prefix: "theme",
        addonList: [theme],
        resolveAddon: (id: string) => [theme.id, theme.filename].includes(id) ? theme : undefined,
        isEnabled: () => enabled,
        hasSettings: themeHasSettings
    };
    const api = new AddonAPI<Theme>(manager as any);
    expect(api.get(theme.id)?.properties?.map(rule => rule.property)).toEqual(["--z", "--a"]);
    expect(api.getAll()[0]).toBe(theme);
    expect(api.openSettings("missing")).toBe(false);
    expect(warnings).toHaveLength(0);
    expect(api.openSettings(theme.id)).toBe(false);
    enabled = true;
    for (const key of [theme.id, theme.filename]) {
        expect(api.openSettings(key)).toBe(true);
        expect(Route.request).toMatchObject({prefix: "theme", id: theme.id});
        Route.close();
    }
    theme.properties = [];
    expect(api.openSettings(theme.filename)).toBe(false);
    expect(warnings).toEqual(["Addons.isDisabled", "Addons.noSettings"]);
    expect(pages).toEqual(["themes", "themes"]);
    expect(Route.request).toBeNull();
});
