import {afterEach, beforeEach, describe, expect, mock, test} from "bun:test";
import {readFileSync} from "node:fs";
import React, {act} from "react";
import {createRoot, type Root} from "react-dom/client";

import {SettingsContext} from "@ui/contexts";
import Dropdown from "@ui/settings/components/dropdown";
import Slider from "@ui/settings/components/slider";

// Keybind's Button imports Spinner; isolate its optional Discord module lookup.
mock.module("@modules/discordmodules", () => ({"default": {}}));
mock.module("electron", () => ({webUtils: {getPathForFile: (file: File) => file.name}}));
mock.module("@common/i18n", () => ({t: (key: string) => key}));
const {default: Filepicker} = await import("@ui/settings/components/file");
const {default: Keybind} = await import("@ui/settings/components/keybind");

Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});

let container: HTMLDivElement;
let root: Root;
let intersectionObserverDescriptor: PropertyDescriptor | undefined;
let togglePopoverDescriptor: PropertyDescriptor | undefined;
const togglePopoverCalls: Array<boolean | undefined> = [];

beforeEach(() => {
    intersectionObserverDescriptor = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
    togglePopoverDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "togglePopover");
    togglePopoverCalls.length = 0;

    class StubIntersectionObserver {
        constructor(_callback: unknown) {}
        observe() {}
        unobserve() {}
        disconnect() {}
    }

    Object.defineProperty(globalThis, "IntersectionObserver", {
        configurable: true,
        writable: true,
        value: StubIntersectionObserver
    });
    Object.defineProperty(HTMLElement.prototype, "togglePopover", {
        configurable: true,
        writable: true,
        value(force?: boolean) {
            togglePopoverCalls.push(force);
        }
    });

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();

    if (intersectionObserverDescriptor) Object.defineProperty(globalThis, "IntersectionObserver", intersectionObserverDescriptor);
    else delete (globalThis as {IntersectionObserver?: unknown;}).IntersectionObserver;

    if (togglePopoverDescriptor) Object.defineProperty(HTMLElement.prototype, "togglePopover", togglePopoverDescriptor);
    else delete (HTMLElement.prototype as {togglePopover?: unknown;}).togglePopover;
});

async function render(children: React.ReactNode) {
    await act(async () => root.render(children));
}

async function changeInput(input: HTMLInputElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", {bubbles: true}));
    });
}

async function pressDropdownKey(target: EventTarget, name: string) {
    const event = new KeyboardEvent("keydown", {key: name, cancelable: true, bubbles: true});
    await act(async () => {target.dispatchEvent(event);});
    return event.defaultPrevented;
}

async function pressKey(type: "keydown" | "keyup", key: string) {
    await act(async () => {
        window.dispatchEvent(new KeyboardEvent(type, {bubbles: true, cancelable: true, key}));
    });
}

describe("choice setting controls", () => {
    test("the shared file picker uses Browse translation and preserves single selection", async () => {
        const changes: string[] = [];
        const picker = (disabled: boolean) => <Filepicker disabled={disabled} onChange={value => changes.push(value)} />;
        await render(picker(false));
        expect(container.querySelector(".bd-file-input-browse")?.textContent).toBe("Settings.browse");
        const input = container.querySelector("input")!;
        Object.defineProperty(input, "files", {value: [new File(["sample"], "chosen.txt")]});
        await act(async () => {input.dispatchEvent(new Event("change", {bubbles: true}));});
        await render(picker(true));
        await act(async () => {input.dispatchEvent(new Event("change", {bubbles: true}));});
        expect(input.disabled).toBe(true);
        expect(changes).toEqual(["chosen.txt"]);
    });

    test("keyboard choice, Escape and empty option transitions release the popover", async () => {
        const options = [{label: "One", value: 1}, {label: "Two", value: 2}];
        const selected: number[] = [];
        const picker = (choices = options) => <Dropdown options={choices} defaultValue={1} onChange={value => selected.push(value)} />;
        await render(picker());
        const button = container.querySelector("button")!;
        const list = container.querySelector<HTMLElement>("[popover]")!;
        const toggle = (newState: string) => list.dispatchEvent(Object.assign(new Event("toggle"), {newState}));
        list.hidePopover = () => {toggle("closed");};
        expect(await pressDropdownKey(button, "ArrowDown")).toBe(true);
        expect(togglePopoverCalls).toEqual([true]);
        await act(async () => {toggle("open");});
        expect(document.activeElement === list).toBe(true);
        await pressDropdownKey(list, "End");
        expect(list.querySelector(".active")?.textContent).toBe("Two");
        expect(list.getAttribute("aria-activedescendant")).toBe(list.querySelector(".active")!.id);
        await pressDropdownKey(list, "Enter");
        expect(selected).toEqual([2]);
        expect(togglePopoverCalls).toEqual([true, false]);
        await act(async () => {toggle("closed"); toggle("open");});
        list.focus();
        expect(await pressDropdownKey(list, "Escape")).toBe(true);
        expect(document.activeElement === button).toBe(true);
        await act(async () => {toggle("open");});
        await render(picker([]));
        expect(await pressDropdownKey(document, "Escape")).toBe(false);
        await render(picker());
        expect(container.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
    });

    test("search keeps focus while the visible dropdown outline follows the option Enter selects", async () => {
        const css = readFileSync(new URL("../../../src/betterdiscord/styles/ui/bdsettings.css", import.meta.url), "utf8");
        const options = ["Aurora", "Dawn", "Dusk", "Night"].map(label => ({label, value: label}));
        const changes: string[][] = [];
        container.style.setProperty("--bd-brand", "blue");
        await render(<>
            <style>{css}</style>
            <Dropdown search multiple options={options} defaultValue={[]} onChange={value => changes.push(value)} />
        </>);
        const list = container.querySelector<HTMLElement>("[popover]")!;
        const search = list.querySelector("input")!;
        await act(async () => {list.dispatchEvent(Object.assign(new Event("toggle"), {newState: "open"}));});
        await changeInput(search, "d");
        const [dawn, dusk] = list.querySelectorAll("li");
        expect(await pressDropdownKey(search, "ArrowDown")).toBe(true);
        expect(document.activeElement === search).toBe(true);
        expect(search.getAttribute("aria-activedescendant")).toBe(dusk.id);
        expect(getComputedStyle(dusk).outlineStyle).toBe("solid");
        expect(getComputedStyle(dawn).outlineStyle).not.toBe("solid");
        await pressDropdownKey(search, "Enter");
        expect(changes).toEqual([["Dusk"]]);
        await pressDropdownKey(search, "ArrowUp");
        expect(getComputedStyle(dawn).outlineStyle).toBe("solid");
        expect(getComputedStyle(dusk).outlineStyle).not.toBe("solid");
        await pressDropdownKey(search, "Enter");
        expect(changes[1]).toEqual(["Dawn", "Dusk"]);
        const labels = container.querySelector(".bd-select-current")!;
        expect(Array.from(labels.children, child => child.textContent)).toEqual(["Dawn", "Dusk"]);
        expect(getComputedStyle(labels).display).toBe("flex");
        expect(getComputedStyle(labels).gap).toBe("6px");
    });

    test("Dropdown follows controlled rerenders, stores default values, and emits scalar selections once", async () => {
        const options = [
            {value: "first", label: "First"},
            {value: "second", label: "Second"}
        ];

        await render(<Dropdown value="first" options={options} />);
        // The wrapper also contains upstream's hidden sizing text.
        expect(container.querySelector(".bd-select-current")?.textContent).toBe("First");

        await render(<Dropdown value="second" options={options} />);
        expect(container.querySelector(".bd-select-current")?.textContent).toBe("Second");

        const changes: unknown[] = [];
        await render(<Dropdown key="uncontrolled" defaultValue="first" options={options} onChange={value => changes.push(value)} />);
        await act(async () => container.querySelectorAll<HTMLLIElement>("li")[1].click());

        expect(container.querySelector(".bd-select-current")?.textContent).toBe("Second");
        expect(changes).toEqual(["second"]);
        expect(togglePopoverCalls).toEqual([false]);
    });

    test("Dropdown combines provider disabled state with local visuals and callback blocking", async () => {
        const changes: string[] = [];
        await render(
            <SettingsContext.Provider value={{value: "first", disabled: true}}>
                <Dropdown defaultValue="second" options={[{value: "first", label: "First"}, {value: "second", label: "Second"}]} onChange={value => changes.push(value)} />
            </SettingsContext.Provider>
        );

        const button = container.querySelector<HTMLButtonElement>("button.bd-select")!;
        await act(async () => container.querySelectorAll<HTMLLIElement>("li")[1].click());

        expect(button.disabled).toBe(true);
        expect(button.classList.contains("bd-select-disabled")).toBe(true);
        expect(changes).toEqual([]);
    });

    test("Slider follows controlled rerenders and emits finite numeric values for every accepted action", async () => {
        await render(<Slider value={1} min={0} max={10} />);
        const controlledInput = container.querySelector<HTMLInputElement>("input")!;
        expect(controlledInput.value).toBe("1");

        await render(<Slider value={7} min={0} max={10} />);
        expect(controlledInput.value).toBe("7");

        const changes: number[] = [];
        await render(<Slider key="uncontrolled" defaultValue={2} min={0} max={10} markers={[8]} onChange={value => changes.push(value)} />);
        const input = container.querySelector<HTMLInputElement>("input")!;
        await changeInput(input, "4");

        const track = container.querySelector<HTMLDivElement>(".bd-slider-track")!;
        Object.defineProperty(track, "getBoundingClientRect", {configurable: true, value: () => ({left: 0, width: 100})});
        await act(async () => track.dispatchEvent(new MouseEvent("click", {bubbles: true, clientX: 50})));
        await act(async () => container.querySelector<HTMLDivElement>(".bd-slider-marker")!.click());

        expect(changes).toEqual([4, 5, 8]);
        expect(changes.every(value => typeof value === "number" && Number.isFinite(value))).toBe(true);
    });

    test("Slider disabled track and marker clicks do not mutate state or invoke callbacks", async () => {
        const changes: number[] = [];
        await render(<Slider defaultValue={2} min={0} max={10} markers={[8]} disabled onChange={value => changes.push(value)} />);

        const input = container.querySelector<HTMLInputElement>("input")!;
        const track = container.querySelector<HTMLDivElement>(".bd-slider-track")!;
        Object.defineProperty(track, "getBoundingClientRect", {configurable: true, value: () => ({left: 0, width: 100})});

        await act(async () => track.dispatchEvent(new MouseEvent("click", {bubbles: true, clientX: 50})));
        await act(async () => container.querySelector<HTMLDivElement>(".bd-slider-marker")!.click());

        expect(input.disabled).toBe(true);
        expect(input.value).toBe("2");
        expect(container.firstElementChild?.classList.contains("bd-slider-disabled")).toBe(true);
        expect(changes).toEqual([]);
    });

    test("Keybind follows controlled display, copies recording arrays, and clears without saving partial keys", async () => {
        await render(<Keybind value={["Control", "H"]} />);
        const controlledInput = container.querySelector<HTMLInputElement>("input")!;
        expect(controlledInput.value).toBe("Ctrl + H");

        await render(<Keybind value={["Alt"]} />);
        expect(controlledInput.value).toBe("Alt");

        const changes: string[][] = [];
        await render(<Keybind key="record" defaultValue={[]} max={2} clearable onChange={value => changes.push(value)} />);
        await act(async () => container.querySelector<HTMLButtonElement>(".bd-keybind-record")!.click());
        await pressKey("keydown", "A");
        await pressKey("keydown", "B");
        await pressKey("keyup", "B");

        expect(changes).toHaveLength(1);
        expect(changes[0]).toEqual(["A", "B"]);

        await act(async () => container.querySelector<HTMLButtonElement>(".bd-keybind-record")!.click());
        await pressKey("keydown", "C");
        await pressKey("keyup", "C");
        expect(changes).toHaveLength(2);
        expect(changes[1]).toEqual(["C"]);
        expect(changes[0]).not.toBe(changes[1]);

        await act(async () => container.querySelector<HTMLButtonElement>(".bd-keybind-record")!.click());
        await pressKey("keydown", "Partial");
        await act(async () => container.querySelector<HTMLButtonElement>(".bd-keybind-clear")!.click());
        await pressKey("keyup", "Partial");

        expect(changes).toEqual([["A", "B"], ["C"], []]);
        expect(container.querySelector<HTMLInputElement>("input")!.value).toBe("");
    });

    test("Keybind disables record, clear, input, and keyboard callbacks together", async () => {
        const changes: string[][] = [];
        await render(<Keybind defaultValue={[]} clearable disabled onChange={value => changes.push(value)} />);

        const record = container.querySelector<HTMLButtonElement>(".bd-keybind-record")!;
        const clear = container.querySelector<HTMLButtonElement>(".bd-keybind-clear")!;
        const input = container.querySelector<HTMLInputElement>("input")!;

        await act(async () => {
            record.click();
            clear.click();
            input.click();
        });
        await pressKey("keydown", "Ignored");

        expect(record.disabled).toBe(true);
        expect(clear.disabled).toBe(true);
        expect(input.disabled).toBe(true);
        expect(container.firstElementChild?.classList.contains("bd-keybind-disabled")).toBe(true);
        expect(changes).toEqual([]);
    });

    test("Keybind cancels recording when effective disabled state changes", async () => {
        const changes: string[][] = [];
        let disabled = false;
        const renderKeybind = () => render(
            <SettingsContext.Provider value={{value: [], disabled}}>
                <Keybind defaultValue={[]} onChange={value => changes.push(value)} />
            </SettingsContext.Provider>
        );

        await renderKeybind();
        await act(async () => container.querySelector<HTMLButtonElement>(".bd-keybind-record")!.click());
        await pressKey("keydown", "Partial");
        expect(container.firstElementChild?.classList.contains("recording")).toBe(true);

        disabled = true;
        await renderKeybind();
        expect(container.firstElementChild?.classList.contains("recording")).toBe(false);

        disabled = false;
        await renderKeybind();
        const keydown = new KeyboardEvent("keydown", {bubbles: true, cancelable: true, key: "Ignored"});
        await act(async () => window.dispatchEvent(keydown));
        const keyup = new KeyboardEvent("keyup", {bubbles: true, cancelable: true, key: "Ignored"});
        await act(async () => window.dispatchEvent(keyup));

        expect(keydown.defaultPrevented).toBe(false);
        expect(keyup.defaultPrevented).toBe(false);
        expect(container.firstElementChild?.classList.contains("recording")).toBe(false);
        expect(changes).toEqual([]);

        await act(async () => container.querySelector<HTMLButtonElement>(".bd-keybind-record")!.click());
        await pressKey("keydown", "Fresh");
        await pressKey("keyup", "Fresh");
        expect(changes).toEqual([["Fresh"]]);
    });
});

test("API builders pass input props through the group but construct their own outer item", async () => {
    for (const module of ["@modules/ipc", "@ui/notices", "@ui/tooltip", "@ui/modals", "@stores/settings", "@stores/notifications", "@stores/toasts", "@ui/floatingwindows", "@ui/settings/components/providertoken"]) {
        mock.module(module, () => ({"default": {}}));
    }
    mock.module("@ui/errorboundary", () => ({"default": ({children}: React.PropsWithChildren) => children}));
    const {default: UI} = await import("@api/ui");
    const ui = new UI();
    const color = ui.buildSettingItem({type: "color", id: "ink", name: "Ink", value: "#123", alpha: true, action: <button />} as any)!;
    expect(color.props.action).toBeUndefined();
    expect((color.props.children as React.ReactElement<any>).props).toMatchObject({alpha: true, defaultValue: "#123"});
    const changes: unknown[] = [];
    const options = [{name: "Custom", value: "custom", description: "Manual", control: <button data-control />}];
    await render(ui.buildSettingsPanel({
        settings: [
            {type: "text", name: "Caption", id: "caption", value: "Before"},
            {type: "radio", name: "Mode", id: "mode", value: "auto", options}
        ],
        onChange: (...args) => changes.push(args)
    }));
    const input = container.querySelector<HTMLInputElement>("#caption")!;
    expect(input.value).toBe("Before");
    expect(container.querySelector("label")?.htmlFor).toBe(input.id);
    await act(async () => container.querySelector<HTMLButtonElement>("[data-control]")!.click());
    expect(changes).toEqual([]);
    await changeInput(input, "After");
    expect(changes).toEqual([[null, "caption", "After"]]);
});
