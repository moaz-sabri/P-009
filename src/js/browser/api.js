// The only file that touches chrome.* / browser.*. Everything else talks to this adapter.
export function createHost(api = globalThis.browser ?? globalThis.chrome) {
    return {
        windowTabs: () => api.tabs.query({ currentWindow: true }),
        allTabs: () => api.tabs.query({}),
        async focusTab(tab) {
            await api.tabs.update(tab.id, { active: true });
            await api.windows.update(tab.windowId, { focused: true });
        },
        async currentTab() {
            const [tab] = await api.tabs.query({ active: true, currentWindow: true });
            return tab ?? null;
        },
        closeTabs: ids => api.tabs.remove(ids),
        openBlank: () => api.tabs.create({}),
        openTab: (url, active = true) => api.tabs.create({ url, active }),
        navigateCurrent: url => api.tabs.update({ url }),
        extensionUrl: path => api.runtime.getURL(path),
        setBadge: text => api.action.setBadgeText({ text }),
        setBadgeColor: color => api.action.setBadgeBackgroundColor({ color }),
        async resetMenus(entries) {
            await api.contextMenus.removeAll();
            for (const entry of entries) {
                await new Promise(resolve => api.contextMenus.create(entry, () => { void api.runtime.lastError; resolve(); }));
            }
        },
        onMenuClick: fn => api.contextMenus.onClicked.addListener(fn),
        onTabsChanged(fn) {
            api.tabs.onActivated.addListener(() => fn());
            api.tabs.onUpdated.addListener((_id, change) => { if (change.url || change.status === "complete") fn(); });
        },
        enablePanelOnClick: () => api.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }),
        openPanel: windowId => api.sidePanel.open({ windowId }),
        async shortcuts() {
            const all = await api.commands.getAll();
            return Object.fromEntries(all.map(c => [c.name, c.shortcut || ""]));
        },
        onCommand: fn => api.commands.onCommand.addListener(fn),
        onInstalled: fn => api.runtime.onInstalled.addListener(fn),
        onStartup: fn => api.runtime.onStartup.addListener(fn)
    };
}
