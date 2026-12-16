import {afterEach, beforeEach, describe, expect, mock, test} from "bun:test";
import React, {act} from "react";
import {createRoot, type Root} from "react-dom/client";

mock.module("@modules/discordmodules", () => ({
    "default": {
        Tooltip: ({children}: {children: (props: Record<string, never>) => React.ReactNode;}) => children({})
    }
}));
mock.module("@common/i18n", () => ({t: (key: string) => key}));

let cancelPick = false;
Object.assign(window, {EyeDropper: class {
    async open() {
        if (cancelPick) throw new Error("cancelled");
        return {sRGBHex: "#123456"};
    }
}});
const {default: ColorPicker} = await import("@ui/settings/components/color");


Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});

afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
});

async function render(children: React.ReactNode) {
    await act(async () => root.render(children));
}

async function chooseColor(input: HTMLInputElement, value: string) {
    await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", {bubbles: true}));
    });
}

function face() {
    return container.querySelector<HTMLButtonElement>("button.bd-color-picker")!;
}

async function openPicker() {
    const dialog = container.querySelector<HTMLElement>(".bd-color-popout")!;
    await act(async () => {dialog.dispatchEvent(Object.assign(new Event("toggle"), {newState: "open"}));});
    expect(face().getAttribute("aria-expanded")).toBe("true");
    return dialog.querySelector<HTMLInputElement>(".bd-color-popout-hex")!;
}

function resetButton() {
    return container.querySelector<HTMLButtonElement>(".bd-color-picker-default")!;
}

describe("Color setting control", () => {
    test("keeps the controlled value separate from the deprecated legacy reset alias", async () => {
        const changes: Array<string | number> = [];
        await render(
            <ColorPicker
                value="#ff0000"
                defaultValue="#00ff00"
                colors={[]}
                onChange={value => changes.push(value)}
            />
        );
        const input = await openPicker();

        expect(input.value).toBe("#ff0000");
        expect(resetButton()).not.toBeNull();

        await act(async () => resetButton().click());

        expect(changes).toEqual(["#00ff00"]);
        expect(input.value).toBe("#ff0000");
    });

    test("prefers explicit defaultColor over the deprecated alias", async () => {
        const changes: Array<string | number> = [];
        await render(
            <ColorPicker
                value="#ff0000"
                defaultValue="#00ff00"
                defaultColor="#0000ff"
                colors={[]}
                onChange={value => changes.push(value)}
            />
        );

        await act(async () => resetButton().click());

        expect(changes).toEqual(["#0000ff"]);
    });

    test("uses uncontrolled defaultValue only for initial state and keeps reset separate", async () => {
        const changes: Array<string | number> = [];
        await render(
            <ColorPicker
                defaultValue="#112233"
                defaultColor="#445566"
                colors={[]}
                onChange={value => changes.push(value)}
            />
        );
        const input = await openPicker();

        expect(input.value).toBe("#112233");
        await act(async () => resetButton().click());

        expect(input.value).toBe("#445566");
        expect(changes).toEqual(["#445566"]);
    });

    test("recognizes numeric zero as a reset color", async () => {
        const changes: Array<string | number> = [];
        await render(
            <ColorPicker
                value="#010101"
                defaultColor={0}
                colors={[]}
                onChange={value => changes.push(value)}
            />
        );

        expect(resetButton()).not.toBeNull();
        await act(async () => resetButton().click());

        expect(changes).toEqual(["#000000"]);
    });

    test("follows controlled rerenders and calls back once for a swatch action", async () => {
        const changes: Array<string | number> = [];
        await render(
            <ColorPicker
                value="#111111"
                colors={["#222222"]}
                onChange={value => changes.push(value)}
            />
        );
        const input = await openPicker();
        expect(input.value).toBe("#111111");

        await render(
            <ColorPicker
                value="#333333"
                colors={["#222222"]}
                onChange={value => changes.push(value)}
            />
        );
        expect(input.value).toBe("#333333");

        await act(async () => container.querySelector<HTMLButtonElement>(".bd-color-picker-swatch-item")!.click());

        expect(changes).toEqual(["#222222"]);
        expect(input.value).toBe("#333333");
    });

    test("calls back once for an uncontrolled custom color change", async () => {
        const changes: Array<string | number> = [];
        await render(<ColorPicker defaultValue="#111111" colors={[]} onChange={value => changes.push(value)} />);
        const input = await openPicker();

        await chooseColor(input, "#abcdef");

        expect(input.value).toBe("#abcdef");
        expect(changes).toEqual(["#abcdef"]);
    });

    test("opacity, typed hex and optional screen selection use one callback and keep cancellation silent", async () => {
        const changes: Array<string | number> = [];
        await render(<ColorPicker alpha defaultValue="#f00" colors={[]} onChange={value => changes.push(value)} />);
        const input = await openPicker();
        expect(input.value).toBe("#ff0000");
        expect(resetButton()).toBeNull();
        const opacity = container.querySelector<HTMLInputElement>(".bd-color-popout-opacity")!;
        await chooseColor(opacity, "50");
        expect(changes).toEqual(["#ff000080"]);
        const eye = container.querySelector<HTMLButtonElement>(".bd-color-popout-eyedropper")!;
        cancelPick = true;
        await act(async () => eye.click());
        expect(changes).toEqual(["#ff000080"]);
        cancelPick = false;
        await act(async () => eye.click());
        await chooseColor(input, "#abc");
        expect(changes).toEqual(["#ff000080", "#12345680", "#aabbcc"]);
    });

    test("the open square accepts keys and pointer picks and blocks callbacks across disabled changes", async () => {
        const changes: Array<string | number> = [];
        const picker = (disabled: boolean) => <ColorPicker defaultValue="#ff0000" disabled={disabled} colors={[]} onChange={value => changes.push(value)} />;
        await render(picker(false));
        const hex = await openPicker();
        expect(container.querySelector(".bd-color-popout-opacity")).toBeNull();
        const area = container.querySelector<HTMLDivElement>(".bd-color-popout-area")!;
        area.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
        let captured = -1;
        area.setPointerCapture = id => {captured = id;};
        await act(async () => {area.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true, pointerId: 5, clientX: 0, clientY: 0}));});
        expect(captured).toBe(5);
        expect(changes).toEqual(["#ffffff"]);
        const move = () => act(async () => {area.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", shiftKey: true, bubbles: true}));});
        await move();
        expect(changes).toEqual(["#ffffff", "#e6e6e6"]);
        const dialog = container.querySelector<HTMLElement>(".bd-color-popout")!;
        let hides = 0;
        dialog.hidePopover = () => {hides++;};
        hex.focus();
        expect(document.activeElement === hex).toBe(true);
        await render(picker(true));
        expect(dialog.querySelectorAll(".bd-color-popout-eyedropper").length).toBe(0);
        expect(hex.isConnected).toBe(false);
        expect(hides).toBe(1);
        expect(face().getAttribute("aria-expanded")).toBe("false");
        const escape = new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true});
        document.dispatchEvent(escape);
        expect(escape.defaultPrevented).toBe(false);
        expect(changes).toHaveLength(2);
        await render(picker(false));
        expect(dialog.querySelectorAll("input").length).toBe(0);
        const reopened = await openPicker();
        expect(reopened.value).toBe("#e6e6e6");
        await chooseColor(reopened, "#234567");
        expect(changes).toEqual(["#ffffff", "#e6e6e6", "#234567"]);
    });

    test("disabled controls block reset, swatch, and custom color callbacks", async () => {
        const changes: Array<string | number> = [];
        await render(
            <ColorPicker
                defaultValue="#111111"
                defaultColor={0}
                colors={["#222222"]}
                disabled
                onChange={value => changes.push(value)}
            />
        );
        expect(face().disabled).toBe(true);
        expect(container.querySelector(".bd-color-popout-hex")).toBeNull();
        await act(async () => {
            resetButton().click();
            container.querySelector<HTMLButtonElement>(".bd-color-picker-swatch-item")!.click();
        });
        expect(changes).toEqual([]);
        expect(face().style.getPropertyValue("--bd-picker-face")).toBe("#111111");
        expect(container.firstElementChild?.classList.contains("bd-color-picker-disabled")).toBe(true);
    });
});
