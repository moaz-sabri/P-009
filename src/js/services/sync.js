// Tells the other extension pages (popup, shelf, background) that data changed.
export function createSync({ name = "p009-sync", Channel = globalThis.BroadcastChannel } = {}) {
    const channel = Channel ? new Channel(name) : null;
    return {
        notify: (type = "changed") => channel?.postMessage({ type }),
        /** @returns {() => void} unsubscribe */
        onChange(fn) {
            const handler = e => fn(e.data);
            channel?.addEventListener("message", handler);
            return () => channel?.removeEventListener("message", handler);
        },
        close: () => channel?.close()
    };
}
