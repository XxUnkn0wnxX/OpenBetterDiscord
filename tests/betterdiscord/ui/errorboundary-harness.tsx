import {afterEach, expect, mock, test} from "bun:test";
import React, {act} from "react";
import {createRoot, type Root} from "react-dom/client";
import type {ErrorBoundaryProps} from "@ui/errorboundary";

Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
let clipboard = "";
let opens = 0;
let root: Root;
const container = document.createElement("div");
const failure = new Error("fixture failed");
Object.assign(globalThis, {DiscordNative: {clipboard: {copy: (text: string) => {clipboard = text;}}}});
mock.module("@modules/discordmodules", () => ({"default": {}}));
mock.module("@modules/ipc", () => ({"default": {openDevTools: () => opens++}}));
mock.module("@stores/config", () => ({"default": {get: () => "test-version"}}));
mock.module("@stores/settings", () => ({"default": {get: () => true, addChangeListener() {}, removeChangeListener() {}}}));
mock.module("@common/logger", () => ({"default": {stacktrace() {}, warn() {}}}));
const {default: Boundary} = await import("@ui/errorboundary");
const {default: KeyboardShortcut} = await import("@ui/base/keyboardshortcut");

function mount() {
    root = createRoot(container, {onCaughtError() {}});
}

afterEach(() => act(() => root.unmount()));

test("a full card displays an abbreviated error, copies its full stack and retries children", () => {
    mount();
    let broken = true;
    const caught = mock();
    function Child() {
        if (broken) throw failure;
        return <span>recovered child</span>;
    }
    act(() => root.render(<Boundary name="Example" id="fixture" onError={caught} style={{paddingTop: 7}}><Child /></Boundary>));
    expect(caught).toHaveBeenCalledWith(failure);
    expect(container.querySelector<HTMLElement>("[role=alert]")?.style.paddingTop).toBe("7px");
    expect(container.querySelector("code")?.textContent).toContain("fixture failed");
    expect(container.querySelector("kbd")).not.toBeNull();
    const click = (label: string) => act(() => [...container.querySelectorAll("button")].find(b => b.textContent === label)!.click());
    act(() => container.querySelector<HTMLButtonElement>(".bd-error-boundary-description")!.click());
    expect(opens).toBe(1);
    click("Copy Error");
    expect(clipboard).toBe(`Example (fixture)\nOpen BetterDiscord vtest-version\n${failure.stack}`);
    broken = false;
    click("Try Again");
    expect(container.textContent).toBe("recovered child");
});

test("size, button choices, caller fallbacks and keycap labels", () => {
    mount();
    function Broken(): React.ReactNode {throw failure;}
    let key = 0;
    const render = (props: ErrorBoundaryProps) => act(() => root.render(<Boundary key={++key} {...props}><Broken /></Boundary>));
    render({size: Boundary.Sizes.SMALL});
    expect(container.querySelector("[role=status]")).not.toBeNull();
    render({size: Boundary.Sizes.MINI});
    expect(container.querySelector("[role=img]")?.getAttribute("aria-label")).toBeTruthy();
    for (const [choice, label] of [[Boundary.Buttons.COPY_ERROR, "Copy Error"], [Boundary.Buttons.TRY_AGAIN, "Try Again"]] as const) {
        render({showButtons: choice, showStackTrace: false});
        expect(container.querySelector("code")).toBeNull();
        expect(container.querySelector(".bd-error-boundary-actions")?.textContent).toBe(label);
    }
    render({showButtons: false});
    expect(container.querySelector(".bd-error-boundary-actions")).toBeNull();
    render({hideError: true, fallback: <span>custom fallback</span>});
    expect(container.textContent).toBe("custom fallback");
    render({hideError: true});
    expect(container.childElementCount).toBe(0);
    act(() => root.render(<KeyboardShortcut keys={["⌘", "⌥", "I"]} className="fixture" />));
    expect(container.querySelector("kbd.fixture")?.textContent).toBe("⌘⌥I");
    expect([...container.querySelectorAll("[aria-label]")].map(keycap => keycap.getAttribute("aria-label"))).toEqual(["Command", "Option"]);
});
