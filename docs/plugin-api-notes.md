# Optional Open BetterDiscord Plugin APIs

Optional APIs that can simplify plugin code, documented separately from the
fork's implementation contracts. Availability below is verified against this
checkout, not inferred from a version number.

[Multi-source mapping](#multi-source-mapping) · [KeyboardShortcut and ErrorBoundary](#keyboardshortcut-and-errorboundary) · [Component rerendering](#bdapireactutilsrerendercomponent) · [Addon settings](#addon-settings-navigation) · [Settings controls](#settings-controls) · [Tables and dropdowns](#table-settings-and-dropdown-inputs) · [Typed `getById`](#typed-bdapiwebpackgetbyid) · [`byDestructure`](#bdapiwebpackfiltersbydestructure) · [`loadEntry`](#bdapiutilsloadentry) · [Maintaining these notes](#keeping-these-notes-current)

| API | Availability in this checkout | What it is for |
| --- | --- | --- |
| `BdApi.Utils.loadEntry` | Present on `develop`; this fork includes an internal compatibility fallback for older runtimes. | Load entry modules referenced by a discovered lazy Webpack loader. |
| `BdApi.Webpack.Filters.byDestructure` | Present on `develop` from the 1.14.3 adaptation; live audit passed on Stable with Electron 37.6.0. | Find exported functions whose source contains a matching destructuring assignment. |
| `BdApi.Webpack.getById<T>()` | Generic typing adopted from upstream 1.14.4; the existing runtime method is unchanged. | Describe the expected result of an ID lookup in TypeScript. |
| `BdApi.Components.TableInput` and `buildSettingsPanel` table settings | Available since the 1.14.6 adaptation. Direct table editing passed on Stable dev. Builder coverage is local. | Edit an array of row objects with typed columns and row operations. |
| `BdApi.Components.DropdownInput` search and multiple modes | Stable dev passed keyboard search, multi-select and single-value table selection. | Filter choices and select multiple values. |
| `BdApi.Themes.openSettings` | Extended through `6ba031be`. ID and filename routing passed on Stable dev. | Open an enabled theme's full settings page. |
| `BdApi.Plugins.openSettings` | Same signature and live provider requirement. Both routes and both settings locations passed on Stable dev. | Open plugin settings in the user's preferred location. |
| `BdApi.Themes.get` and `getAll` | The ordered `properties` array matched across both getters on Stable dev and is reflected in generated types. | Inspect settings metadata in source order. |
| `ColorInput.alpha`, `RadioInput` option `control`, `SettingItem.action`, `TextInput.id` | All four optional direct inputs passed strict type checks and a [Stable dev plugin test](#settings-controls). | Add opacity, custom option controls, label actions and accessible input labels. |
| `BdApi.ReactUtils.rerenderComponent` | Adopted from upstream 1.14.6. The API and private scheduler discovery are present; real-client scheduler discovery and a harmless render consumer still require the final native audit. | Apply a component patch or unpatch to matching mounted fibers. |
| [Multi-source mapping](#multi-source-mapping) | Verified on Discord Stable with Electron 37.6.0. The audit checked write-through on plugin-owned objects and matched real Discord export and declaration owners. | Give stable names to matching properties while retaining their original owners. |
| [KeyboardShortcut and ErrorBoundary](#keyboardshortcut-and-errorboundary) | Verified on Discord Stable with Electron 37.6.0. The audit rendered modifier labels and eight error fallback cases. Copy, Retry and keyboard focus were checked manually. | Display accessible key combinations and recover an individual React subtree after an error. |

## KeyboardShortcut and ErrorBoundary

`BdApi.Components.KeyboardShortcut` displays an ordered list of keys and accepts a CSS class. Its modifier symbols have localized accessible labels. Register any keyboard action separately.

```js
const {React, Components} = BdApi;
const shortcut = React.createElement(Components.KeyboardShortcut, {keys: ["⌘", "⌥", "I"]});
```

`BdApi.Components.ErrorBoundary` wraps a plugin-owned React subtree. Its default full card can show an abbreviated stack, copy the original error and retry by remounting its children. Use the small labelled icon or the mini icon for compact areas. The optional `style` prop applies to the default fallback.

```js
const {ErrorBoundary} = BdApi.Components;
const panel = BdApi.React.createElement(ErrorBoundary, {
    name: "Example plugin",
    size: ErrorBoundary.Sizes.FULL,
    showStackTrace: false,
    showButtons: ErrorBoundary.Buttons.TRY_AGAIN
}, BdApi.React.createElement(MyPanel));
```

`Sizes` also includes `SMALL` and `MINI`. On the full card, `showButtons` accepts `true` (both actions), `false`, `Buttons.COPY_ERROR` or `Buttons.TRY_AGAIN`. A truthy custom `fallback` takes priority and `onError` still receives the error. With `hideError` and no custom fallback, the failed subtree renders nothing. A retry can recover when the underlying condition has cleared. The application crash screen and its provider/manual reporting controls have their own lifecycle.

## Multi-source mapping

`BdApi.Utils.mapObject(...sources, mappers)` visits own enumerable properties in source order. The first match for each mapper wins. A mapped property reads from and writes through to its original owner. An unmatched name reads as `undefined`. The existing single-source form still accepts arrays as one indexed source.

```js
const settings = {a: "compact"};
const counters = {b: 3};
const mapped = BdApi.Utils.mapObject(settings, counters, {
    mode: value => typeof value === "string",
    count: value => typeof value === "number"
});
mapped.count = 4; // counters.b is now 4
```

For a known Discord module, pass `map`, `mapDeclarations: true` and `mapExports: true` to an option-based Webpack search. Exports are considered first, then declarations for any remaining names. For example, a plugin that already has a verified module filter and two value filters can use them together:

```js
function findComponentAndHelper(moduleFilter, componentFilter, helperFilter) {
    return BdApi.Webpack.getModule(moduleFilter, {
        map: {component: componentFilter, helper: helperFilter},
        mapDeclarations: true,
        mapExports: true
    });
}
```

Check each result before use. Discord can change private exports between builds. The `mapExports` flag alone leaves ordinary export mapping intact. Existing `declarationFilter` and raw member-search precedence still apply. The deprecated `getMangled` helpers have their own single-source mapping path.

## `BdApi.ReactUtils.rerenderComponent`

After patching or unpatching an inspected React component export, request a
refresh of its mounted instances:

```js
function refreshMountedExport(verifiedModule, key) {
    if (typeof BdApi.ReactUtils.rerenderComponent !== "function") return;
    if (typeof verifiedModule?.[key] !== "function") return;
    BdApi.ReactUtils.rerenderComponent([verifiedModule, key]);
}
```

Discover and validate the actual component before patching it. Call the helper
after applying a patch and again after unpatching if the mounted UI needs to
reflect that change. It also accepts a function directly and an optional
`(fiber) => boolean` predicate to restrict matching instances. The upstream
implementation follows patched-function identity through `__originalFunction`;
plugins should not create or alter that internal property themselves.

The method returns `void`, rather than a count or completion promise. It scans
the current `app-mount` React root and depends on Discord's private reconciler
exports to queue and schedule updates on the same lane. Missing roots and
non-function inputs do nothing. When scheduler discovery is unavailable, the
upstream helper does not schedule a render, but still replaces matching fiber
type references before checking that capability. It is not a general DOM
rerender command or a guarantee that a private Discord component is compatible.

Focused real-API fixtures cover direct/module-key input, traversal and filtering,
patch/unpatch identity, alternates, scheduling and missing capabilities. Existing
optional recovery-stack discovery remains intact. A supported-client audit must
still verify both scheduler exports and a gentle mounted consumer through patch,
refresh, unpatch and refresh; native success is pending.

## Addon settings navigation

Use an installed addon's ID (normally its declared name) or filename. Call the
method on the manager so it keeps its receiver. The static API and an instance
such as `new BdApi("MyPlugin")` share these managers. For example, connect
each function to its own button in a plugin.

```js
function openTheme() {
    return BdApi.Themes.openSettings?.("Night.theme.css") ?? false;
}

function openPlugin() {
    return BdApi.Plugins.openSettings?.("ExamplePlugin") ?? false;
}
```

A `true` result means the request was queued before category navigation.
Rendering can still fail later. A missing addon returns `false` silently.
A disabled addon or one without eligible settings returns `false` with a
warning. Neither call enables an addon or starts a plugin to look for a panel.

**Themes** use the full page even when plugins use Floating Modal. The card,
Shift-click menu and API use parsed settings when available, including an empty
list after browser filtering. Before evaluation, the manager can inspect the
theme source. A page follows the current theme by ID across reloads, shows a
stopped message on disable and closes on removal. Back returns to Themes.
Reset All is a separate, confirmed action.

**Plugin compatibility** still requires a live, callable `getSettingsPanel`
for the API and Shift-click. A card may discover a provider from source before
a plugin starts. **Plugin Settings Location** selects Full Page (default) or
Floating Modal on the next opening. Both use the original instance as receiver
and call its provider once. DOM, string, function and React results still work.
A successful `null` or `undefined` result uses the legacy modal wrapper for
plugins that open their own UI. A thrown error follows the error path.
Matching unload or loss of the opened instance closes the page without calling
its replacement.

**Stable dev checks.** A test plugin opened both addons by ID and filename on
Discord Stable 0.0.402 with Electron 37.6.0. Each request returned `true` and
the expected panel appeared. Floating Modal applied only to plugins. Keyboard
Back returned to the corresponding list and kept Discord Settings open.
Missing, disabled and ineligible addons, stale callbacks and nullish providers
were checked in local fixtures. See the [tested revisions and limits](fork-specific-changes.md#stable-dev-settings-checks).

### Reading theme metadata

**Migration for plugin authors** — `theme.properties` changed from a record
keyed by CSS property name to an optional ordered `ThemeSetting[]`. Update
name-based lookups. The array describes named rules in winning source order.
Parsing can precede browser registration, so a rule may disappear at startup.

```js
const theme = BdApi.Themes.get("Night.theme.css");
const accent = Array.isArray(theme?.properties)
    ? theme.properties.find(setting => setting.property === "--accent")
    : undefined;
console.log(accent?.name, accent?.initialValue);

for (const entry of BdApi.Themes.getAll()) {
    if (Array.isArray(entry?.properties)) console.log(entry.id, entry.properties.length);
}
```

Treat this as descriptive metadata. An initial value can differ from the
current selection. There is no public settings writer or image store API.
On Stable dev, the plugin found the same theme by ID, filename and list lookup.
All 15 sample settings appeared in source order and had computed CSS values.
Filtering of rejected declarations has local fixture coverage.

## Settings controls

These four optional inputs are available directly on `BdApi.Components`.
This example can be used as a plugin's settings panel. It logs the selected
colour and keeps the other values in the panel for this opening.

```js
function ExamplePanel() {
    const {createElement: h, useState} = BdApi.React;
    const {ColorInput, RadioInput, SettingItem, TextInput} = BdApi.Components;
    const [caption, setCaption] = useState("Night");
    const id = "example-plugin-caption";
    return h("div", null,
        h(SettingItem, {
            id, name: "Caption",
            action: h("button", {type: "button", onClick: () => setCaption("Night")}, "Reset")
        }, h(TextInput, {id, value: caption, onChange: setCaption})),
        h(RadioInput, {
            defaultValue: "auto",
            options: [
                {name: "Automatic", value: "auto"},
                {name: "Custom", value: "custom",
                    control: h(TextInput, {ariaLabel: "Custom name", defaultValue: ""})}
            ]
        }),
        h(ColorInput, {
            defaultValue: "#f00", defaultColor: 0, alpha: true,
            onChange: hex => console.log("Selected colour", hex)
        })
    );
}

// Return this element from getSettingsPanel().
const panel = BdApi.React.createElement(ExamplePanel);
```

| Optional input | Default and local result | Stable dev plugin result |
| --- | --- | --- |
| `ColorInput.alpha` | Defaults to `false`. The popout expands `#f00` to `#ff0000`. Opaque picker edits use six digits. Numeric reset `0` now emits `#000000` instead of `#0`. | 50% red emitted `#ff000080`. Default restored `#000000`. |
| `RadioInput` option `control` | Omit for an ordinary option. The control sits outside the label, so editing it leaves selection alone. `description` takes precedence over the legacy `desc`. | Typing in Custom left Automatic selected. Clicking the Custom label selected it. |
| `SettingItem.action` | Omit for the usual label. A supplied node follows the label. Children and the default divider remain in place. | The separate Reset action restored the original caption. |
| `TextInput.id` | Optional. The actual input receives this ID and a matching label can target it. Changes still supply a string. | Clicking the caption label focused the input. Typing delivered a string. |

The custom colour button opens a popout. Plugins that queried the old native
`input[type=color]` should use component props and callbacks. `defaultColor`
sets the reset target. With a controlled `value`, the deprecated `defaultValue`
reset alias still works when `defaultColor` is absent. With an uncontrolled
input, `defaultValue` sets only the starting colour. Disabling an open picker
closes it.

**Builder limits** — `BdApi.UI.buildSettingItem` and `buildSettingsPanel`
keep their existing schema. The group forwards input props, including the text
ID. Untyped colour alpha and radio controls reached the inputs in local checks,
but neither field is declared on the builder settings. The group constructs
its outer item without `action`. Use the direct components above for these
options. A strict consumer of the generated declarations verified both API
forms, metadata, all four direct inputs and these builder restrictions.
The example panel also mounted in a simulated client. The Stable dev results
above cover direct components. The optional screen eyedropper, pointer capture
and focus restoration still need separate native checks.

## Table settings and dropdown inputs

`BdApi.UI.buildSettingsPanel` accepts a `table` setting with an array of row
objects and `columns`, supplied as an ID-keyed object or an ordered array of
column definitions with IDs:

```js
const panel = BdApi.UI.buildSettingsPanel({
    settings: [{
        type: "table",
        id: "rules",
        name: "Rules",
        value: [{enabled: true, label: "Example"}],
        columns: {
            enabled: {type: "switch", label: "Enabled", default: true},
            label: {type: "string", label: "Label", enableWith: "enabled"}
        }
    }],
    onChange: (_category, settingId, rows) => {
        // Persist rows through the plugin's own settings/data path.
        console.log(settingId, rows);
    }
});
// Return panel from the plugin's getSettingsPanel().
```

Column types are `string`, `array`, `boolean`, `switch`, `dropdown` and
`multiselect`. A column's `enableWith` refers to another boolean field in the
same row. Dropdown options use `{label, value}`, with optional HTTPS icons and
`search: true`; multiselect cells store arrays of selected values. Users can
add, duplicate, delete and reorder rows. A change reports the new row array;
individual-setting callbacks still run before the panel callback, once each.

For a standalone control, use `BdApi.Components.TableInput` with `columns` and
either controlled `value` or an initial `defaultValue`, plus `onChange`.
`DropdownInput` also accepts `multiple` and `search`; single-value changes stay
scalar, while multiple mode returns an array in option order. These are upstream
contracts. Arrow keys navigate an open list, and Escape dismisses it before
Discord Settings handles the key. When a list loses all its options it releases
Escape. `SliderInput` keeps numeric callbacks and disabled guards while its
markers use the new inline alignment.

The fork uses explicit React context providers for its Electron 35.x–37.x
compatibility target and preserves provider/local disabled handling. Focused
fixtures cover row operations, dependencies, callback order, multiple selection
and options arriving after an empty list. On Stable dev, filtering the list
and pressing the arrow keys moved the outline while search kept focus. Enter
selected two visibly separated labels. Hiding and restoring the choices worked.
The test plugin also enabled a row, changed its dropdown, added a row and
reordered it. The plugin kept those edits in memory. Persist the callback
value yourself if edits should survive closing the panel. Release-client
validation remains open.

## Typed `BdApi.Webpack.getById`

TypeScript plugins can supply the shape they expect from an existing module ID:

```ts
type ExpectedModule = {getValue(): string};
const module = BdApi.Webpack.getById<ExpectedModule>(verifiedModuleId);
if (module) console.log(module.getValue());
```

`verifiedModuleId` must come from inspection of the target Discord build; module
IDs can change. The generic is erased and does not validate an export's shape
or load a missing module. With `raw: true`, describe the raw module object
instead of its exports. Missing lookups and invalid arguments retain the
existing empty result; `fatal: true` retains the existing throwing behavior.
This addition changes declarations only and needs no new native capability.
Source/declaration checks and native runtime evidence remain separate.

## `BdApi.Webpack.Filters.byDestructure`

This filter accepts one or more property names and returns a predicate for
`BdApi.Webpack.getModule` or related Webpack searches. The [reviewed upstream
implementation](https://github.com/BetterDiscord/BetterDiscord/blob/3eafabae8c4ccc28aeb2ff97239f757ee87cbe17/src/betterdiscord/webpack/filter.ts)
checks function source for `}=` groups, takes the nearest
preceding `{`, splits the group on commas and `:`/`=`, and checks that every
requested name appears in the same group.

For example, a function containing `({channelId: c, guildId: g}=props)` can
match both names:

```js
const {Filters, getModule} = BdApi.Webpack;
if (typeof Filters.byDestructure === "function") {
    const filter = Filters.byDestructure("channelId", "guildId");
    const matchedExport = getModule(filter, {searchExports: true});
    // Inspect matchedExport before using it; these property names are illustrative.
}
```

This is a source-text heuristic, not a JavaScript parser. It does not match
ordinary function-parameter destructuring such as `function ({channelId}) {}`;
the source must contain the implementation's `}=` marker. Formatting and
minification can affect the result. Use it as a convenient search filter, then
check that the returned export has the behavior your plugin needs.

### Practical uses

Property names are illustrative. Inspect the target function on the client;
matching common properties alone does not identify the right export.

| Use | Example | Check |
| --- | --- | --- |
| Find a React component | Search for `message` and `compact` extracted from props. | Verify the returned component; channel and member components need their own characteristic props. |
| Find a handler or utility | Search for `channelId` and `guildId` in options. | Aliases such as `channel` and `guild` do not change the matched property names. |
| Repair a lookup after Discord updates | A verified property pair may still find a renamed function. | Recheck its source and behavior; its properties or responsibilities may change. |
| Narrow a broad search | Combine with a source-string or another filter. | `Filters.combine(...)` requires every filter to match. |

For example, a combined lookup can distinguish message-related components:

```js
const {Filters, getModule} = BdApi.Webpack;
if (typeof Filters.byDestructure === "function") {
    const candidate = getModule(Filters.combine(
        Filters.byDestructure("message", "compact"),
        Filters.byStrings("your-verified-source-marker")
    ), {searchExports: true});
    // Handle an absent match and verify candidate before calling or patching it.
}
```

Replace `your-verified-source-marker` with a distinctive literal from the
intended function's inspected source. This pattern does not identify a
particular component. Discovery does not call or modify the match or load
missing chunks.

### Compatibility evidence

The implementation uses ordinary JavaScript string and array operations; it
does not depend on `Map.prototype.getOrInsertComputed` or browser/Electron
APIs. Its operations are already available to the fork's older Electron targets;
no new engine fallback is needed. Focused checks exercise the upstream matching
semantics and public API on pinned Bun 1.1.20.

A temporary live audit on 2026-10-14 (Melbourne), using this fork’s 1.14.3 build
from `91b26615` on Discord Stable with Electron 37.6.0 / Chromium 138.0.7204.251,
passed twice: seven source-pattern checks per run, three verified cached-export
matches (`children`, `channelId`, `guildId`), and zero lookup errors. It did not
call matched functions or force-load chunks. This establishes operation on that
client, not the identity or behavior of every potential plugin target. Recheck
the source shape on other clients and handle an absent match.

## `BdApi.Utils.loadEntry`

The fork exposes this helper in [`BdApi.Utils`](../src/betterdiscord/api/utils.ts)
and implements it in [`webpack/lazy.ts`](../src/betterdiscord/webpack/lazy.ts).
`loadEntry(loader)` takes a function or source string for an actual discovered
lazy Webpack loader. It recognizes the supported `Promise.all([...]).then(...)`
chunk-loader shape, loads eligible chunks, and returns an array of entry
module exports. It is not a general URL importer, a chunk-ID lookup, or a
replacement for discovering the loader in the current Discord build.

**This helper is opt-in.** Open BetterDiscord does not scan for or load lazy entries
automatically. A plugin calls `loadEntry` when it needs the exports associated
with a verified loader.

Pass a loader found through a verified Webpack query; do not copy an example
module ID and assume it is stable across Discord builds. Keep loading on a
plugin action or setup path where appropriate, rather than repeating it during
every render:

```js
async function loadFeatureEntries(discoveredLoader) {
    if (typeof BdApi.Utils.loadEntry !== "function") return [];
    if (typeof discoveredLoader !== "function") return [];

    try {
        const entries = await BdApi.Utils.loadEntry(discoveredLoader);
        if (entries === null || entries.length === 0) return [];
        return entries;
    }
    catch (error) {
        console.error("Could not load the feature entries", error);
        return [];
    }
}
```

`null` means the input was empty or its source did not match a supported lazy
loader pattern. An empty array means no entry exports were loaded. Chunk or
module loading can reject, so callers should handle errors. The helper skips
chunk files identified as workers and caches its worker check internally.

This fork preserves the upstream input and result contract. Internally, it uses
`Map.prototype.getOrInsertComputed` when available and a private fallback when
not; it does not patch `Map.prototype` or add another plugin-facing API.

The 1.14.3 adaptation leaves both this helper and its compatibility patch
unchanged. Prior runtime validation remains applicable to that unchanged code;
the new `byDestructure` audit did not retest `loadEntry` or alter its behavior.

`BdApi.Utils.loadEntry` is unrelated to the removed legacy plugin-instance
`load()` lifecycle callback. Use the lifecycle contract supported by the host;
these APIs are not interchangeable.

## Keeping these notes current

When reviewing another optional upstream plugin API, add its purpose, a small
verified example, practical use cases, and its exact branch availability here.
Every newly adopted optional API or feature needs a focused audit on the
supported older client even when no installed plugin uses it; use a temporary
audit plugin when needed. Record source checks and native runtime evidence
separately, with tested runtime versions and any unavailable paths. Reuse prior
evidence for unchanged helpers and repeat affected checks when their behavior
or runtime capabilities change. Keep this as a plugin-development quick
reference, not a second fork-contract ledger.
