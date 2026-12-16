import {mock} from "bun:test";


type SettingsState = Record<string, Record<string, unknown>>;
type Scenario = "missing" | "missing-setting" | "saved-false" | "saved-true" | "legacy-store-disabled" | "saved-modal" | "invalid-settings-location" | "reset" | "development";

const scenario = process.env.SETTINGS_DEFAULTS_SCENARIO as Scenario;
const development = scenario === "development";
const freshSettings = scenario === "missing" || development;
const stored: SettingsState | undefined = freshSettings
    ? undefined
    : {
        store: scenario === "missing-setting" ? {} : scenario === "legacy-store-disabled" ? {bdAddonStore: false} : {alwaysEnable: scenario === "saved-true"},
        addons: scenario === "saved-modal" || scenario === "reset"
            ? {settingsLocation: "modal"}
            : scenario === "invalid-settings-location" ? {settingsLocation: "unknown"} : {}
    };
const writes: SettingsState[] = [];

const jsonStore = {
    get: () => stored,
    set: (_file: "settings", value: SettingsState) => writes.push(structuredClone(value))
};

mock.module(import.meta.resolve("../../../src/betterdiscord/stores/json.ts"), () => ({"default": jsonStore}));
mock.module("@stores/config", () => ({"default": {isDevelopment: development, isCanary: false}}));
if (!freshSettings) mock.module("@common/i18n", () => ({t: (key: string) => key}));
mock.module("@common/logger", () => ({"default": {error: () => {}}}));
mock.module("@modules/discordmodules", () => ({"default": {}}));
mock.module("lucide-react", () => ({PaletteIcon: class {}, PlugIcon: class {}}));

const {default: Settings} = await import("../../../src/betterdiscord/stores/settings");

const assert = (condition: boolean, message: string): void => {
    if (!condition) throw new Error(message);
};

Settings.initialize();

if (freshSettings) {
    const categories = Settings.collections.find(c => c.id === "settings")!.settings;
    const panels = categories.filter(c => c.id === "debug");
    assert(panels.length === 1, "Expected one Debug category in both development and production.");
    const [debug] = panels;
    const ids = debug.settings.map(item => item.id);
    for (const id of ["texttest", "slidertest", "radiotest", "maxWidth", "keybindtest", "colortest", "tabletest"]) {
        assert(ids.includes(id), `Missing Debug control ${id}.`);
    }

    const {default: i18n} = await import("@common/i18n");
    for (const locale of ["en-US", "en-GB"] as const) {
        i18n.setLocale(locale);
        assert(debug.name === "Debug", `Missing Debug heading in ${locale}.`);
        for (const item of debug.settings) {
            for (const field of ["name", "note"] as const) {
                const label = item[field];
                assert(Boolean(label?.trim()) && label !== "String not found!", `Missing debug.${item.id}.${field} in ${locale}.`);
            }
        }
    }
}

const value = Settings.get<boolean>("settings", "store", "alwaysEnable");
const setting = Settings.getSetting("settings", "store", "alwaysEnable");
assert(setting?.defaultValue === true, `Expected alwaysEnable defaultValue to be true, got ${String(setting?.defaultValue)}.`);
assert(Settings.getSetting("settings", "store", "bdAddonStore") === undefined, "Expected the removed Addon Store checkbox to be absent.");
assert(Settings.get<boolean>("settings", "store", "bdAddonStore") === undefined, "Expected the removed Addon Store checkbox to have no active setting value.");
assert(Settings.getSetting("settings", "store", "addonEmbeds")?.disabled === undefined, "Expected addon embeds to have no Addon Store dependency.");
const locationSetting = Settings.getSetting("settings", "addons", "settingsLocation");
assert(locationSetting?.defaultValue === "page", `Expected settingsLocation defaultValue to be page, got ${String(locationSetting?.defaultValue)}.`);
assert((locationSetting as any)?.options.map((option: {value: string;}) => option.value).join(",") === "page,modal", "Expected settingsLocation to offer page and modal options.");

if (scenario === "reset") {
    assert(value === false, `Expected saved false before reset, got ${String(value)}.`);
    Settings.resetCollection("settings");
    assert(Settings.get<boolean>("settings", "store", "alwaysEnable") === true, "Reset did not restore alwaysEnable to true.");
    assert(writes.at(-1)?.store.alwaysEnable === true, "Reset did not persist alwaysEnable=true.");
    assert(Settings.get<string>("settings", "addons", "settingsLocation") === "page", "Reset did not restore settingsLocation to page.");
    assert(writes.at(-1)?.addons.settingsLocation === "page", "Reset did not persist settingsLocation=page.");
}
else {
    const expected = freshSettings || scenario === "missing-setting" || scenario === "saved-true" || scenario === "legacy-store-disabled";
    assert(value === expected, `Expected alwaysEnable=${String(expected)}, got ${String(value)}.`);
    const expectedLocation = scenario === "saved-modal" ? "modal" : "page";
    assert(Settings.get<string>("settings", "addons", "settingsLocation") === expectedLocation, `Expected settingsLocation=${expectedLocation}.`);
}
