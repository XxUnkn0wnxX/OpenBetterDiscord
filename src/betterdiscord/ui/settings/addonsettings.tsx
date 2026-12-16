import Logger from "@common/logger";
import React, {useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode} from "react";
import {t} from "@common/i18n";
import {ChevronRightIcon} from "lucide-react";
import SimpleMarkdown from "@structs/markdown";
import Toasts from "@stores/toasts";
import Modals from "@ui/modals";
import ErrorBoundary from "@ui/errorboundary";
import Text from "@ui/base/text";
import SettingsTitle from "@ui/settings/title";
import {useStateFromStores} from "@ui/hooks";
import {SettingsTitleContext} from "@ui/settings";
import {addonContext, addonText, authorByline} from "./addonshared";
import {watchAddonSettingsUnload, type AddonSettingsOpening} from "@utils/addonsettingsmodal";
import ThemeSettingsPanel, {ThemeResetAllButton} from "./themesettings";
import type {Addon} from "@typed/addon";
import type {Plugin} from "@modules/pluginmanager";

export interface ResolvedAddonSettings {
    addon: Plugin;
    instance: Plugin["instance"];
    result: unknown;
    error: Error | null;
    opening: AddonSettingsOpening;
    revision: number;
}

type Snapshot = {addon: Plugin; instance: Plugin["instance"]; enabled: boolean;} | null;
function sameSnapshot(left: Snapshot, right: Snapshot) {
    return left?.addon === right?.addon && left?.instance === right?.instance && left?.enabled === right?.enabled;
}

export default function AddonSettingsPage({payload, onClose}: {payload: ResolvedAddonSettings; onClose(): void;}) {
    const {store} = useContext(addonContext);
    const {addon, instance, opening} = payload;
    const addonId = addon.id;
    const snapshot = useStateFromStores(store, () => {
        const current = store.addonList.find(entry => entry.id === addonId) as Plugin | undefined;
        if (!current) return null;
        return {addon: current, instance: current.instance, enabled: store.isEnabled(addonId)};
    }, [addonId], sameSnapshot);
    const isOwned = Boolean(snapshot && snapshot.addon === addon && snapshot.instance === instance && snapshot.enabled && opening.isCurrent());
    const closed = useRef(false);
    const close = useCallback(() => {
        if (closed.current) return;
        closed.current = true;
        onClose();
    }, [onClose]);
    const panel = useMemo<{content: ReactNode | null; error: Error | null;}>(() => {
        if (payload.error) return {content: null, error: payload.error};
        try {return {content: Modals.createAddonSettingsContent(payload.result as Parameters<typeof Modals.createAddonSettingsContent>[0]), error: null};}
        catch (err) {return {content: null, error: err instanceof Error ? err : new Error(String(err))};}
    }, [payload]);

    const titleName = isOwned ? addonText(addon.name) : null;

    useLayoutEffect(() => {
        const unwatch = watchAddonSettingsUnload({id: addonId, type: store.prefix}, close);
        if (!opening.isCurrent()) close();
        opening.release();
        return unwatch;
    }, [addonId, store.prefix, close, opening]);

    useLayoutEffect(() => {
        if (!isOwned) close();
    }, [isOwned, close]);

    useEffect(() => {
        const error = panel.error;
        if (!error || titleName == null) return;
        Toasts.show(t("Addons.settingsError", {name: titleName}), {type: "error"});
        Logger.stacktrace("Addon Settings", "Unable to get settings panel for " + titleName + ".", error);
    }, [panel, titleName]);

    if (titleName == null) return null;

    return <SettingsPageFrame addon={addon} close={close}>
        {panel.error
            ? <Text color={Text.Colors.STATUS_RED}>{t("Addons.settingsError", {name: titleName})}</Text>
            : <ErrorBoundary id={`addon-settings-${addon.id}`} name="Addon Settings">{panel.content}</ErrorBoundary>}
    </SettingsPageFrame>;
}

export function ThemeSettingsPage({themeId, onClose}: {themeId: string; onClose(): void;}) {
    const {store} = useContext(addonContext);
    const theme = useStateFromStores(store, () => store.addonList.find(entry => entry.id === themeId), [store, themeId]);
    useLayoutEffect(() => {
        if (!theme) onClose();
    }, [theme, onClose]);

    if (!theme) return null;
    return <SettingsPageFrame addon={theme} close={onClose}>
        <ErrorBoundary id={`addon-settings-${themeId}`} name="Addon Settings">
            <ThemeSettingsPanel themeId={themeId} />
        </ErrorBoundary>
    </SettingsPageFrame>;
}

function SettingsPageFrame({addon, close, children}: {addon: Addon; close(): void; children: ReactNode;}) {
    const {title, store} = useContext(addonContext);
    const set = useContext(SettingsTitleContext);
    const rootRef = useRef<HTMLDivElement>(null);
    const addonId = addon.id;
    const titleName = addonText(addon.name);

    useLayoutEffect(() => {
        const root = rootRef.current;
        if (!root) return;
        const host = root.closest("[class*='contentColumn']") ?? root.closest("[class*='panel']");
        if (!(host instanceof HTMLElement)) return;
        host.classList.add("bd-addon-settings-host");
        return () => host.classList.remove("bd-addon-settings-host");
    }, [addonId]);

    useLayoutEffect(() => {
        set(
            <SettingsTitle
                key="title"
                text={(
                    <div className="bd-addon-title" data-showing-settings="true">
                        <button type="button" className="bd-addon-settings-back bd-addon-title-home" onClick={close} aria-label={t("Paginator.back")}>
                            <span className="bd-addon-settings-back-content">
                                <ChevronRightIcon size="1em" style={{transform: "rotate(180deg) scale(1.3)"}} />
                                <span>{title}</span>
                            </span>
                        </button>
                        <span className="bd-addon-title-current">
                            <ChevronRightIcon size="1em" style={{transform: "scale(1.3)"}} />
                            <span>{titleName}</span>
                        </span>
                    </div>
                )}
            >
                {store.prefix === "theme" && <ThemeResetAllButton themeId={addonId} />}
            </SettingsTitle>
        );
    }, [set, close, title, titleName, store.prefix, addonId]);

    const version = addonText(addon.version);
    const author = addonText(addon.author);
    const description = addonText(addon.description);
    const authorNode = addon.authorLink
        ? <a className="bd-link bd-link-website" href={addon.authorLink} target="_blank" rel="noopener noreferrer">{author}</a>
        : <span>{author}</span>;

    return (
        <div ref={rootRef} className="bd-addon-settings">
            <div className="bd-addon-settings-intro">
                <div className="bd-addon-settings-heading">
                    <span className="bd-addon-settings-name">{titleName}</span>
                    {version && <span className="bd-addon-settings-version">v{version}</span>}
                    {author && <span className="bd-addon-settings-author">{authorByline(authorNode)}</span>}
                </div>
                {description && <div className="bd-description bd-addon-settings-description">{SimpleMarkdown.parseToReact(description)}</div>}
            </div>
            <div className="bd-addon-settings-panel">{children}</div>
        </div>
    );
}
