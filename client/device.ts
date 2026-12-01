import { useSyncExternalStore } from "react";

/**
 * Which space this computer uses, remembered on this device only.
 *
 * Paseo 0.15 has no device-scoped plugin settings (they arrive in later versions as
 * `scope: "device"`), and the index document lives on the host, shared by every computer that
 * connects to it. The desktop app runs plugin code in a web renderer with localStorage, so the
 * choice is kept there. Where no such storage exists (mobile), callers fall back to picking a
 * space by hand. Replace this module with a device-scoped settings document once the app supports it.
 */
type KV = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

function storage(): KV | null {
  try {
    const s = (globalThis as { localStorage?: KV }).localStorage;
    return s && typeof s.getItem === "function" ? s : null;
  } catch {
    return null;
  }
}

const key = (home: string) => `work-indexs:device-space:${home}`;
const listeners = new Set<() => void>();

export function deviceStorageAvailable(): boolean {
  return storage() !== null;
}

export function getDeviceSpace(home: string): string | null {
  try {
    return storage()?.getItem(key(home)) ?? null;
  } catch {
    return null;
  }
}

export function setDeviceSpace(home: string, spaceId: string | null): void {
  const s = storage();
  if (!s) return;
  try {
    if (spaceId) s.setItem(key(home), spaceId);
    else s.removeItem(key(home));
  } catch {
    return;
  }
  for (const l of listeners) l();
}

/** Re-renders every surface on this device when its space binding changes. */
export function useDeviceSpace(home: string): string | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => getDeviceSpace(home),
  );
}
