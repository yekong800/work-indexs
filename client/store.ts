import { useSettings } from "@getpaseo/plugin/client";
import { useEffect, useSyncExternalStore } from "react";
import { normalizeSpace } from "../shared/logic";
import { deviceStorageAvailable, setDeviceSpace, useDeviceSpace } from "./device";
import { DEFAULT_SPACE_ID, emptySpace, type IndexDoc, indexSettings, type Space } from "../shared/model";

type Ready = { values: IndexDoc; revision: string; save(values: IndexDoc, revision: string): Promise<boolean>; reload(): Promise<void> };

/**
 * Serializes writes. useSettings saves a whole document against a revision, so two quick edits
 * would conflict; each queued edit waits for the previous save's new revision to arrive.
 */
class Writer {
  private latest: Ready | null = null;
  private waiters: { from: string; resolve(): void }[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  feed(state: Ready): void {
    this.latest = state;
    this.waiters = this.waiters.filter((w) => {
      if (w.from === state.revision) return true;
      w.resolve();
      return false;
    });
  }

  private nextRevision(from: string, timeoutMs: number): Promise<void> {
    if (this.latest && this.latest.revision !== from) return Promise.resolve();
    return new Promise((resolve) => {
      const waiter = { from, resolve };
      this.waiters.push(waiter);
      setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        resolve();
      }, timeoutMs);
    });
  }

  mutate(fn: (doc: IndexDoc) => IndexDoc): Promise<boolean> {
    const run = this.queue.then(async () => {
      const cur = this.latest;
      if (!cur) return false;
      const next = fn(cur.values);
      if (next === cur.values) return true;
      const ok = await cur.save(next, cur.revision);
      if (ok) await this.nextRevision(cur.revision, 4000);
      else await cur.reload();
      return ok;
    });
    this.queue = run.catch(() => false);
    return run;
  }
}

const writer = new Writer();

// ---------------------------------------------------------------------------
// Undo: one step, shared by the panel and the organize screen.
// ---------------------------------------------------------------------------

interface UndoEntry { spaceId: string; before: Space; label: string; at: number }
let undoEntry: UndoEntry | null = null;
const undoListeners = new Set<() => void>();
function setUndo(entry: UndoEntry | null) {
  undoEntry = entry;
  for (const l of undoListeners) l();
}
export function useUndo(): UndoEntry | null {
  return useSyncExternalStore(
    (l) => {
      undoListeners.add(l);
      return () => undoListeners.delete(l);
    },
    () => undoEntry,
  );
}
export function clearUndo(): void {
  setUndo(null);
}

// ---------------------------------------------------------------------------

export interface SpaceRef { id: string; name: string }

export interface IndexState {
  status: "loading" | "ready" | "error";
  error: string | null;
  doc: IndexDoc;
  spaces: SpaceRef[];
  resolveSpaceId(preferred: string | null | undefined): string;
  /** This computer remembers its own space (desktop). False on clients without local storage. */
  deviceBound: boolean;
  /** True when this computer can remember a space but has not chosen one yet. */
  needsDeviceChoice: boolean;
  space(id: string): Space;
  /** Applies an edit to one space. A label makes it undoable. */
  edit(spaceId: string, fn: (space: Space) => Space, label?: string): Promise<boolean>;
  undo(): Promise<boolean>;
  editDoc(fn: (doc: IndexDoc) => IndexDoc): Promise<boolean>;
  /** Remembers an explicit space choice: on this computer when possible, else as the shared default. */
  rememberSpace(spaceId: string): void;
}

const EMPTY_DOC: IndexDoc = { spaces: {}, lastSpace: null };

/** `home` is the serverId of the host serving this plugin; bare legacy ids belong to it. */
export function useIndex(home: string): IndexState {
  const settings = useSettings(indexSettings);
  const deviceSpace = useDeviceSpace(home);
  const canBind = deviceStorageAvailable();
  const ready = settings.status === "ready";
  useEffect(() => {
    if (settings.status === "ready") writer.feed({ values: settings.values, revision: settings.revision, save: settings.save, reload: settings.reload });
  });
  const doc = ready ? settings.values : EMPTY_DOC;
  const spaces: SpaceRef[] = Object.entries(doc.spaces).map(([id, s]) => ({ id, name: s.name }));
  if (spaces.length === 0) spaces.push({ id: DEFAULT_SPACE_ID, name: "默认" });

  const space = (id: string): Space => doc.spaces[id] ?? emptySpace(spaces.find((s) => s.id === id)?.name ?? "默认");
  const deviceValid = deviceSpace !== null && spaces.some((s) => s.id === deviceSpace);
  // A computer's own choice wins, so the same host shows each computer its own space.
  const resolveSpaceId = (preferred: string | null | undefined): string => {
    if (deviceValid) return deviceSpace!;
    if (preferred && spaces.some((s) => s.id === preferred)) return preferred;
    if (doc.lastSpace && spaces.some((s) => s.id === doc.lastSpace)) return doc.lastSpace;
    return spaces[0]!.id;
  };
  const edit = async (spaceId: string, fn: (space: Space) => Space, label?: string) => {
    let before: Space | null = null;
    const ok = await writer.mutate((d) => {
      const stored = d.spaces[spaceId] ?? emptySpace(spaceId === DEFAULT_SPACE_ID ? "默认" : spaceId);
      const cur = normalizeSpace(stored, home);
      const next = fn(cur);
      if (next === cur && cur !== stored) return { ...d, spaces: { ...d.spaces, [spaceId]: cur } };
      if (next === cur) return d;
      before = cur;
      return { ...d, spaces: { ...d.spaces, [spaceId]: next } };
    });
    if (ok && label && before) setUndo({ spaceId, before, label, at: Date.now() });
    return ok;
  };
  const undo = async () => {
    const entry = undoEntry;
    if (!entry) return false;
    setUndo(null);
    return writer.mutate((d) => ({ ...d, spaces: { ...d.spaces, [entry.spaceId]: entry.before } }));
  };
  const editDoc = (fn: (doc: IndexDoc) => IndexDoc) => writer.mutate(fn);
  const rememberSpace = (spaceId: string) => {
    if (canBind) {
      setDeviceSpace(home, spaceId);
      return;
    }
    if (doc.lastSpace !== spaceId) void writer.mutate((d) => (d.lastSpace === spaceId ? d : { ...d, lastSpace: spaceId }));
  };

  return {
    status: settings.status === "ready" ? "ready" : settings.status === "loading" ? "loading" : "error",
    error: settings.status === "error" || settings.status === "invalid" ? settings.error : null,
    doc, spaces, resolveSpaceId, space, edit, undo, editDoc, rememberSpace,
    deviceBound: canBind && deviceValid,
    needsDeviceChoice: canBind && !deviceValid && settings.status === "ready",
  };
}

let idCounter = 0;
export function makeId(prefix = "z"): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
