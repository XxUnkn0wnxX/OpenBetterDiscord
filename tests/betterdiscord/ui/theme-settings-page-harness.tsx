import {expect, mock, test} from "bun:test";
import {readFileSync} from "node:fs";
import React, {act, useSyncExternalStore} from "react";
import {createRoot} from "react-dom/client";
import Store from "@stores/base";
import route from "@stores/addonsettings";
import {parseThemeSettings} from "@modules/themes/settings";
import {ThemeValues} from "@modules/themes/values";
import type {Theme} from "@modules/thememanager";

Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
const titleContext = React.createContext<(title: React.ReactNode) => void>(() => {});
class StoreFixture extends Store {}
const manager = Object.assign(new StoreFixture(), {
    prefix: "theme",
    enabled: true,
    addonList: [] as Theme[],
    resolveAddon(id: string) {return this.addonList.find(item => item.id === id);},
    isEnabled() {return this.enabled;}
});
const values = new ThemeValues({
    load: () => ({}),
    save: () => {},
    write: () => {},
    release: () => {},
    probe: (_theme, entries) => entries.map(([setting, value]) => value.includes("invalid.png") ? "invalid" : value === setting.initialValue ? "default" : "changed"),
    schedule: () => () => {},
    delay: 100
});
let location = "modal";
let reads = 0;
let confirmation: (() => void) | undefined;
mock.module("electron", () => ({webUtils: {}}));
mock.module("@modules/thememanager", () => ({"default": manager}));
mock.module("@modules/themes/store", () => ({"default": values, "themeImages": {}}));
mock.module("@modules/discordmodules", () => ({"default": {Tooltip: ({children}: any) => children({})}}));
mock.module("@stores/settings", () => ({"default": {get: () => {reads++; return location;}}}));
mock.module("@stores/json", () => ({"default": {}}));
mock.module("@stores/toasts", () => ({"default": {}}));
mock.module("@common/i18n", () => ({t: (key: string) => key}));
mock.module("@structs/markdown", () => ({"default": {parseToReact: (text: string) => text}}));
mock.module("@ui/errorboundary", () => ({"default": ({children}: any) => children}));
mock.module("@ui/settings", () => ({SettingsTitleContext: titleContext}));
mock.module("@ui/base/button", () => ({"default": Object.assign(({children, disabled, onClick, "aria-label": label}: any) => (
    <button disabled={disabled} aria-label={label} onClick={onClick}>{children}</button>
), {Sizes: {}, Looks: {}, Colors: {}})}));
mock.module("@ui/modals", () => ({"default": {
    showConfirmationModal: (_title: string, _message: string, options: {onConfirm(): void;}) => {confirmation = options.onConfirm;}
}}));
mock.module("@ui/settings/addonstore", () => ({"default": () => <div data-store />}));
mock.module("@ui/settings/addonlist", () => ({"default": () => <div data-list />}));
const {default: AddonPage} = await import("@ui/settings/addonpage");
const {createSettingsTitleStore} = await import("@ui/settings/title");

function makeTheme(id: string, name: string) {
    const css = `@property --enabled { syntax: "true | false"; inherits: true; initial-value: false; name: "Enabled"; group: "Options"; }
@property --accent { syntax: "<color>"; inherits: true; initial-value: #f00; name: "Accent"; group: "Options"; }
@property --link { syntax: "<url>"; inherits: true; initial-value: url("default.png"); name: "Background"; }`;
    const theme = {id, slug: id, name, css, properties: parseThemeSettings(css).settings} as Theme;
    Object.defineProperty(theme, "instance", {get() {throw new Error("A theme has no plugin instance");}});
    values.apply(theme);
    return theme;
}

test("theme pages follow IDs and publish independent Back and reset actions to retained titles", async () => {
    const titles = createSettingsTitleStore();
    const mount = () => document.body.appendChild(document.createElement("div"));
    const host = mount();
    const root = createRoot(host);
    const headers = [mount(), mount()];
    const roots = headers.map(node => createRoot(node));
    function Header() {
        const {text, children} = useSyncExternalStore(titles.subscribe, titles.getSnapshot);
        return <>{text}{children}</>;
    }
    const first = makeTheme("one", "Night");
    const second = makeTheme("two", "Day");
    manager.addonList = [first, second];
    const open = (id: string) => act(async () => {route.open("theme", id);});
    const back = (node = headers[0]) => node.querySelector<HTMLButtonElement>(".bd-addon-settings-back")!;
    const reset = (node = headers[0]) => node.querySelector<HTMLButtonElement>("[aria-label=\"ThemeSettings.resetAll\"]")!;
    // Match the renderer's import order, including the later generic focus rules.
    const css = ["addonsettings", "focus"].map(name =>
        readFileSync(new URL(`../../../src/betterdiscord/styles/ui/${name}.css`, import.meta.url), "utf8")
    ).join("\n");
    await act(async () => {
        for (const header of roots) header.render(<Header />);
        root.render(<titleContext.Provider value={titles.publish}>
            <style>{css}</style>
            <AddonPage title="Themes" store={manager as any} />
        </titleContext.Provider>);
    });
    await open("one");
    expect(route.request).toBeNull();
    expect(host.querySelector(".bd-theme-settings .expanded")).not.toBeNull();
    for (const header of headers) {
        expect(back(header).getAttribute("aria-label")).toBe("Paginator.back");
        expect(back(header).hasAttribute("title")).toBe(false);
        expect(back(header).querySelector(".bd-addon-settings-back-content")?.textContent).toBe("Themes");
        expect(header.querySelector(".bd-addon-title-current")?.textContent).toBe("Night");
        expect(reset(header).disabled).toBe(true);
    }
    headers[0].style.setProperty("--bd-brand", "blue");
    back().focus();
    const ring = getComputedStyle(back());
    expect(ring.outlineStyle).toBe("solid");
    expect(ring.outlineWidth).toBe("2px");
    expect(ring.outlineOffset).toBe("-2px");
    const input = () => host.querySelector<HTMLInputElement>("#--enabled")!;
    await act(async () => input().click());
    expect(input().checked).toBe(true);
    expect(reset(headers[1]).disabled).toBe(false);
    await act(async () => host.querySelector<HTMLButtonElement>(".bd-theme-setting-reset")!.click());
    expect(input().checked).toBe(false);
    await act(async () => input().click());
    await act(async () => reset().click());
    expect(confirmation).toBeFunction();
    confirmation = undefined; // dismiss the confirmation
    expect(input().checked).toBe(true);
    await act(async () => reset(headers[1]).click());
    await act(async () => {confirmation!();});
    expect(input().checked).toBe(false);
    expect(reset().disabled).toBe(true);
    const dialog = host.querySelector<HTMLElement>(".bd-color-popout")!;
    await act(async () => {dialog.dispatchEvent(Object.assign(new Event("toggle"), {newState: "open"}));});
    const opacity = dialog.querySelector<HTMLInputElement>(".bd-color-popout-opacity")!;
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(opacity, "50");
        opacity.dispatchEvent(new Event("input", {bubbles: true}));
    });
    expect(values.getSaved("one")["--accent"]).toBe("#ff000080");
    await act(async () => reset().click());
    await act(async () => {confirmation!();});
    expect(opacity.value).toBe("100");
    const link = host.querySelector<HTMLInputElement>("#--link")!;
    const type = (text: string) => act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(link, text);
        link.dispatchEvent(new Event("input", {bubbles: true}));
    });
    await type("first.png");
    expect(values.getSaved("one")).toEqual({});
    await act(async () => {link.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));});
    expect(values.getSaved("one")["--link"]).toContain("first.png");
    await type("second.png");
    await act(async () => {link.dispatchEvent(new FocusEvent("focusout", {bubbles: true}));});
    expect(values.getSaved("one")["--link"]).toContain("second.png");
    await type("invalid.png");
    await act(async () => {link.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));});
    expect(link.value).toBe("invalid.png");
    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect(values.getSaved("one")["--link"]).toContain("second.png");
    const oldBack = (titles.getSnapshot().text as React.ReactElement<any>).props.children[0].props.onClick;
    location = "page";
    await open("one");
    await act(async () => {oldBack();});
    expect(host.querySelector(".bd-theme-settings")).not.toBeNull();
    await act(async () => {manager.addonList[0] = makeTheme("one", "Updated"); manager.emitChange();});
    expect(headers.every(node => node.textContent?.includes("Updated"))).toBe(true);
    await act(async () => {manager.enabled = false; manager.emitChange();});
    expect(host.querySelector(".bd-theme-settings-stopped")).not.toBeNull();
    await act(async () => {manager.enabled = true; manager.emitChange();});
    await open("two");
    expect(reset().disabled).toBe(true);
    await act(async () => {roots[1].unmount();});
    roots[1] = createRoot(headers[1]);
    await act(async () => roots[1].render(<Header />));
    expect(headers[1].textContent).toContain("Day");
    expect(reset(headers[1]).disabled).toBe(true);
    await act(async () => headers[1].querySelector<HTMLElement>(".bd-addon-title-current")!.click());
    expect(host.querySelector(".bd-theme-settings")).not.toBeNull();
    await act(async () => back().click());
    expect(host.querySelector("[data-list]")).not.toBeNull();
    await open("one");
    expect(reset().disabled).toBe(false);
    await act(async () => {manager.addonList.shift(); manager.emitChange();});
    expect(host.querySelector("[data-list]")).not.toBeNull();
    expect(reset().disabled).toBe(true);
    expect(reads).toBe(0);
    await act(async () => {root.unmount(); for (const header of roots) header.unmount();});
});
