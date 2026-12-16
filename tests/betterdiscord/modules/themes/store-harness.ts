import {expect, mock, spyOn, test} from "bun:test";
import path from "node:path";
import type {Theme} from "@modules/thememanager";

const files = new Map<string, string>();
const writes: string[] = [];
const tags: Array<Record<string, string>> = [];
const releases: string[] = [];
let failSave = false;
let sweeps = 0;
const fs = {
    readFileSync: (file: string) => {
        const data = files.get(file);
        if (data === undefined) throw new Error("missing");
        return Buffer.from(data);
    },
    writeFileSync: (file: string, data: string) => {
        if (failSave && file.endsWith("theme-settings.json")) throw new Error("save failed");
        files.set(file, data);
        writes.push(file);
    },
    existsSync: (file: string) => file.endsWith("theme-images"),
    readdirSync: () => {sweeps++; return [];},
    mkdirSync: () => {},
    unlinkSync: (name: string) => {
        if (!files.delete(name)) throw new Error("missing file");
    },
    statSync: () => ({size: 0})
};
mock.module("fs", () => ({"default": fs}));
mock.module("@stores/toasts", () => ({"default": {error: () => {}, success: () => {}}}));
mock.module("@common/i18n", () => ({t: (key: string) => key}));
mock.module("@common/utils", () => ({parseJsDoc: () => ({})}));
for (const dependency of ["@stores/settings", "@ui/modals", "@ui/floatingwindows", "@ui/misc/addoneditor", "@polyfill/remote", "@modules/emitter", "@modules/ipc", "@modules/react"]) {
    mock.module(dependency, () => ({"default": {}}));
}
mock.module("@polyfill/fs", () => ({"default": fs}));
mock.module("@stores/config", () => ({"default": {get: () => "/virtual"}}));
mock.module("@common/logger", () => ({"default": {warn: () => {}}}));
mock.module(import.meta.resolve("../../../../src/betterdiscord/modules/themes/probe"), () => ({
    probeValues: (_id: string, _properties: unknown, entries: Array<[unknown, string]>) => entries.map(([, value]) => value === "bad" ? "invalid" : value === "red" ? "default" : "changed"),
    releaseProbes: (id: string) => releases.push(id)
}));
mock.module(import.meta.resolve("../../../../src/betterdiscord/modules/themes/tags"), () => ({
    writeSettingsTag: (_slug: string, values: Record<string, string>) => tags.push({...values})
}));
const {default: manager} = await import("@modules/thememanager");
const {default: dom} = await import("@modules/dommanager");
const {default: values} = await import("../../../../src/betterdiscord/modules/themes/store");
const {default: json} = await import("../../../../src/betterdiscord/stores/json");
const theme = {id: "sample", slug: "sample", name: "Sample", properties: [{property: "--accent", initialValue: "red"}]} as Theme;
const file = (name: string) => path.resolve("/virtual", `${name}.json`);
const saved = () => JSON.parse(files.get(file("theme-settings"))!);

test("real store coordinates live values, debounce, lifecycle and independent data", () => {
    json.set("addon-updater", {plugin: {version: "1"}});
    values.apply(theme);
    const seen: string[] = [];
    const unsubscribe = values.addChangeListener(() => seen.push(values.getValue(theme, "--accent")));
    // Exercise the production debounce without relying on wall-clock scheduling.
    const timers = new Map<number,() => void>();
    let next = 0;
    const schedule = spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, delay: number) => {
        expect(delay).toBe(100);
        timers.set(++next, fn);
        return next;
    }) as unknown as typeof setTimeout);
    const cancel = spyOn(globalThis, "clearTimeout").mockImplementation(id => {timers.delete(Number(id));});
    try {
        values.setValue(theme, "--accent", "blue");
        expect(seen).toEqual(["blue"]);
        values.setValue(theme, "--accent", "green");
        expect(files.has(file("theme-settings"))).toBe(false);
        expect(tags).toEqual([]);
        expect(timers.size).toBe(1);
        timers.get(next)!();
    }
    finally {
        schedule.mockRestore();
        cancel.mockRestore();
    }
    expect(saved()).toEqual({sample: {"--accent": "green"}});
    expect(tags).toEqual([{"--accent": "green"}]);
    expect(writes.filter(name => name === file("theme-settings"))).toHaveLength(1);
    expect(values.setValue(theme, "--accent", "bad")).toBeNull();
    expect(values.getValue(theme, "--accent")).toBe("green");
    values.remove(theme);
    expect(releases).toEqual(["sample"]);
    expect(values.getSaved("sample")).toEqual({"--accent": "green"});
    values.apply(theme);
    expect(values.getValue(theme, "--accent")).toBe("green");
    values.setValue(theme, "--accent", "blue");
    window.dispatchEvent(new Event("beforeunload"));
    expect(saved()).toEqual({sample: {"--accent": "blue"}});
    values.reset(theme, "--accent");
    expect(saved()).toEqual({});
    values.setValue(theme, "--accent", "green");
    values.flush();
    values.remove(theme);
    values.forget(theme.id);
    values.flush();
    expect(saved()).toEqual({});
    expect(json.get("addon-updater")).toEqual({plugin: {version: "1"}});
    expect(JSON.parse(files.get(file("addon-updater"))!)).toEqual({plugin: {version: "1"}});
    unsubscribe();
});

test("failed disk save does not sweep images", () => {
    values.apply(theme);
    values.setValue(theme, "--accent", "blue");
    const before = sweeps;
    failSave = true;
    expect(() => values.flush()).toThrow("save failed");
    expect(sweeps).toBe(before);
    failSave = false;
    values.remove(theme);
});

test("manager filters registered rules before applying and forgets only after deletion succeeds", () => {
    class Property {
        name = "--accent";
        syntax = "\"<color>\"";
        inherits = true;
        initialValue = "red";
    }
    class Scope {cssRules = [new Property()];}
    class Layer {cssRules = [new Scope()];}
    Object.assign(globalThis, {CSSPropertyRule: Property, CSSLayerBlockRule: Layer, CSSScopeRule: Scope});
    const inject = spyOn(dom, "injectTheme").mockImplementation(() => {
        const style = document.createElement("style");
        Object.defineProperty(style, "sheet", {value: {cssRules: [new Layer()]}});
        return style;
    });
    const css = (name: string) => `@property --${name} { syntax: "<color>"; inherits: true; initial-value: red; name: "${name}"; }`;
    const current = {id: "real", slug: "real", name: "Real", filename: "real.theme.css", fileContent: css("accent") + css("dropped")} as Theme;
    manager.addonList.push(current);
    expect(manager.hasSettings(current)).toBe(true);
    manager.initAddon(current);
    expect(current.properties).toHaveLength(2);
    expect(manager.startAddon(current.id)).toBe(true);
    expect(current.properties?.map(s => s.property)).toEqual(["--accent"]);
    expect(manager.hasSettings(current)).toBe(true);
    expect(values.setValue(current, "--dropped", "blue")).toBeNull();
    expect(values.setValue(current, "--accent", "blue")).toBe("blue");
    values.flush();
    manager.stopAddon(current);
    expect(values.getSaved(current.id)).toEqual({"--accent": "blue"});
    current.fileContent = css("dropped");
    manager.initAddon(current);
    manager.startAddon(current);
    expect(current.properties).toHaveLength(0);
    expect(manager.hasSettings(current)).toBe(false);
    expect(values.getSaved(current.id)).toEqual({"--accent": "blue"});
    manager.stopAddon(current);
    current.fileContent = css("accent");
    manager.initAddon(current);
    manager.startAddon(current);
    expect(values.getValue(current, "--accent")).toBe("blue");
    expect(() => manager.deleteAddon(current.id)).toThrow("missing file");
    expect(values.getSaved(current.id)).toEqual({"--accent": "blue"});
    files.set(path.resolve("/virtual", current.filename), current.css);
    manager.deleteAddon(current.filename);
    values.flush();
    expect(saved().real).toBeUndefined();
    expect(files.has(path.resolve("/virtual", current.filename))).toBe(false);
    inject.mockRestore();
});
