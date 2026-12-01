import { getPaseoClient, useHosts, usePaseo } from "@getpaseo/plugin/client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentInput, Directory, HostInfo, ProjectInput, WorkspaceInput } from "../shared/logic";
import { toAgent, toProject, toWorkspace } from "../shared/parse";

type PaseoApi = ReturnType<typeof usePaseo>;

interface Page { entries: unknown[]; pageInfo?: { nextCursor?: string | null; hasMore?: boolean } }

/** Reads every page of a directory list; stops after 20 pages as a guard. */
async function readAll(fetchPage: (cursor: string | undefined) => Promise<Page>): Promise<unknown[]> {
  const out: unknown[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await fetchPage(cursor);
    out.push(...page.entries);
    const next = page.pageInfo?.nextCursor;
    if (!page.pageInfo?.hasMore || !next) break;
    cursor = next;
  }
  return out;
}

export async function readHost(paseo: PaseoApi, serverId: string): Promise<Pick<Directory, "projects" | "workspaces" | "agents">> {
  const [projectList, wsEntries, agentEntries] = await Promise.all([
    paseo.projects.list(),
    readAll((cursor) => paseo.workspaces.list({ page: { limit: 200, ...(cursor ? { cursor } : {}) } } as never) as Promise<Page>),
    readAll((cursor) => paseo.agents.list({ page: { limit: 200, ...(cursor ? { cursor } : {}) } } as never) as Promise<Page>),
  ]);
  return {
    projects: ((projectList as { projects?: unknown[] }).projects ?? []).map((p) => toProject(p, serverId)).filter((p): p is ProjectInput => p !== null),
    workspaces: wsEntries.map((w) => toWorkspace(w, serverId)).filter((w): w is WorkspaceInput => w !== null),
    agents: agentEntries.map((a) => toAgent(a, serverId)).filter((a): a is AgentInput => a !== null),
  };
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("超时")), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

export interface DirectoryState {
  dir: Directory | null;
  error: string | null;
  now: number;
  refresh(): void;
}

type HostRef = { serverId: string; label: string; online: boolean };

/**
 * Projects, workspaces and agents of every host this app knows. Online hosts are read through the
 * app's existing connections, so they do not need this plugin installed. Offline hosts are listed
 * with loaded=false and keep their zones.
 */
export function useDirectory(home: { id: string; label: string }): DirectoryState {
  const selected = usePaseo();
  const appHosts = useHosts();
  const hosts: HostRef[] = useMemo(() => {
    const list = appHosts.map((h) => ({ serverId: h.serverId, label: h.label, online: h.status === "online" }));
    // Older apps may not list hosts; always include the host serving this plugin.
    if (!list.some((h) => h.serverId === home.id)) list.unshift({ serverId: home.id, label: home.label, online: true });
    return list;
  }, [appHosts, home.id, home.label]);
  const hostKey = hosts.map((h) => `${h.serverId}:${h.online ? 1 : 0}:${h.label}`).join(",");

  const [dir, setDir] = useState<Directory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [tick, setTick] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    const releases: (() => void)[] = [];
    const apiFor = (serverId: string): PaseoApi => (serverId === home.id ? selected : getPaseoClient(serverId));

    const load = async () => {
      const results = await Promise.all(hosts.map(async (h): Promise<{ info: HostInfo; data: Awaited<ReturnType<typeof readHost>> | null }> => {
        if (!h.online) return { info: { ...h, loaded: false, error: null }, data: null };
        try {
          const data = await withTimeout(readHost(apiFor(h.serverId), h.serverId), 15_000);
          return { info: { ...h, loaded: true, error: null }, data };
        } catch (err) {
          return { info: { ...h, loaded: false, error: err instanceof Error ? err.message : String(err) }, data: null };
        }
      }));
      if (!alive) return;
      const next: Directory = { hosts: results.map((r) => r.info), projects: [], workspaces: [], agents: [] };
      for (const r of results) {
        if (!r.data) continue;
        next.projects.push(...r.data.projects);
        next.workspaces.push(...r.data.workspaces);
        next.agents.push(...r.data.agents);
      }
      const homeResult = results.find((r) => r.info.serverId === home.id);
      setDir(next);
      setError(homeResult && !homeResult.info.loaded ? homeResult.info.error : null);
      setNow(Date.now());
    };
    // Directory updates arrive in bursts; coalesce them into one re-read.
    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), 800);
    };
    void load();

    type Sub = { subscription?: { subscribe(h: { snapshot(): void; update(): void; error?(): void }): void; release(): unknown } };
    const watch = (start: () => Promise<Sub>) => {
      start()
        .then((result) => {
          const sub = result.subscription;
          if (!sub) return;
          if (!alive) {
            void sub.release();
            return;
          }
          sub.subscribe({ snapshot() {}, update: schedule, error() {} });
          releases.push(() => void sub.release());
        })
        .catch(() => {
          // Live updates are best effort; the minute timer below still refreshes.
        });
    };
    for (const h of hosts) {
      if (!h.online) continue;
      try {
        const api = apiFor(h.serverId);
        watch(() => api.workspaces.list({ subscribe: {}, page: { limit: 1 } } as never) as never);
        watch(() => api.agents.list({ subscribe: {}, page: { limit: 1 } } as never) as never);
      } catch {
        // A host that just went away is picked up again when its status changes.
      }
    }
    const minute = setInterval(() => void load(), 60_000);
    return () => {
      alive = false;
      clearInterval(minute);
      if (timer.current) clearTimeout(timer.current);
      for (const release of releases) release();
    };
    // hostKey captures host membership, status and labels.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, hostKey, home.id, tick]);

  return { dir, error, now, refresh: () => setTick((t) => t + 1) };
}
