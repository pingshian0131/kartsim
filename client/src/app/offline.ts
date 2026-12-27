// Only the packaged macOS build uses this mode. Web builds and Node tests keep
// the normal account and network flow, independent of connectivity or URL.
export const offline = (import.meta as ImportMeta & { env?: { MODE?: string } }).env?.MODE === "macos";
