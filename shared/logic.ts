import { type Level, type Space, type Zone, ZONE_COLORS } from "./model";

// ---------------------------------------------------------------------------
// Directory inputs: the slices of Paseo's project / workspace / agent lists the index needs.
// ---------------------------------------------------------------------------

export type SessionStatus = "running" | "needs_input" | "attention" | "failed" | "done";

export interface ProjectInput {
  serverId: string;
  id: string;
  name: string;
  rootPath: string;
}

export interface WorkspaceInput {
  serverId: string;
  id: string;
  projectId: string;
  projectName: string;
  projectRoot: string;
  directory: string;
  title: string;
  status: SessionStatus;
  /** Epoch ms of the last activity, or null when unknown. */
  activityAt: number | null;
  branch: string | null;
}

export interface AgentInput {
  serverId: string;
  id: string;
  workspaceId: string;
  title: string;
  status: string;
  activityAt: number | null;
  requiresAttention: boolean;
}

export interface HostInfo {
  serverId: string;
  label: string;
  /** The app is connected to it. */
  online: boolean;
  /** Its lists were read in this refresh. Only loaded hosts can prove an item is gone. */
  loaded: boolean;
  error: string | null;
}

export interface Directory {
  hosts: HostInfo[];
  projects: ProjectInput[];
  workspaces: WorkspaceInput[];
  agents: AgentInput[];
}

// ---------------------------------------------------------------------------
// Keys: one index spans hosts, so every stored id is qualified by its host.
// ---------------------------------------------------------------------------

export function itemKey(serverId: string, id: string): string {
  return `${serverId}|${id}`;
}

/** Splits a stored key. A bare id comes from the single-host version and belongs to `home`. */
export function parseKey(key: string, home: string): { serverId: string; id: string } {
  const i = key.indexOf("|");
  return i < 0 ? { serverId: home, id: key } : { serverId: key.slice(0, i), id: key.slice(i + 1) };
}

/** Rewrites bare ids to `home|id` and moves legacy scopes to the home host. Idempotent. */
export function normalizeSpace(space: Space, home: string): Space {
  const legacyAssign = (m: Record<string, string>) => Object.keys(m).some((k) => !k.includes("|"));
  const needs = legacyAssign(space.assign.project) || legacyAssign(space.assign.session)
    || space.pinned.some((k) => !k.includes("|")) || space.scopes.length > 0;
  if (!needs) return space;
  const qualify = (m: Record<string, string>) => {
    const out: Record<string, string> = {};
    for (const [k, z] of Object.entries(m)) {
      const q = k.includes("|") ? k : itemKey(home, k);
      if (!(q in out) || k.includes("|")) out[q] = z;
    }
    return out;
  };
  const hostScopes = { ...space.hostScopes };
  if (space.scopes.length > 0 && !(home in hostScopes)) hostScopes[home] = space.scopes;
  return {
    ...space,
    assign: { project: qualify(space.assign.project), session: qualify(space.assign.session) },
    pinned: [...new Set(space.pinned.map((k) => (k.includes("|") ? k : itemKey(home, k))))],
    scopes: [],
    hostScopes,
  };
}

export function scopesFor(space: Space, serverId: string, home: string): string[] {
  return space.hostScopes[serverId] ?? (serverId === home ? space.scopes : []);
}

// ---------------------------------------------------------------------------
// Scope: whose items these are.
// ---------------------------------------------------------------------------

export type Ownership = "mine" | "system" | "other";

/** Team Work collaboration, account preflight and similar helpers live under ~/.paseo. */
export function isSystemPath(path: string): boolean {
  return /\/\.paseo(\/|$)/.test(path);
}

export function normalizePrefix(prefix: string): string {
  const trimmed = prefix.trim();
  if (trimmed.length > 1 && trimmed.endsWith("/")) return trimmed.replace(/\/+$/, "");
  return trimmed;
}

export function matchesPrefix(path: string, prefix: string): boolean {
  const p = normalizePrefix(prefix);
  if (!p) return false;
  return path === p || path.startsWith(p.endsWith("/") ? p : `${p}/`);
}

export function ownership(path: string, scopes: readonly string[]): Ownership {
  if (isSystemPath(path)) return "system";
  const usable = scopes.map(normalizePrefix).filter(Boolean);
  if (usable.length === 0) return "mine";
  return usable.some((s) => matchesPrefix(path, s)) ? "mine" : "other";
}

// ---------------------------------------------------------------------------
// Rows shown by the panel and the organize screen.
// ---------------------------------------------------------------------------

export interface AgentRow {
  id: string;
  title: string;
  status: string;
  activityAt: number | null;
  attention: boolean;
}

export interface Row {
  level: Level;
  /** `serverId|id`, used for zones and stars. */
  key: string;
  serverId: string;
  hostLabel: string;
  id: string;
  name: string;
  /** Project name for sessions, root path for projects. */
  sub: string;
  projectId: string;
  zoneId: string | null;
  pinned: boolean;
  status: SessionStatus;
  activityAt: number | null;
  system: boolean;
  branch: string | null;
  /** Sessions: agents in the workspace. Projects: empty. */
  agents: AgentRow[];
  /** Projects: number of sessions. Sessions: number of agents. */
  count: number;
  /** Projects: starred sessions inside. Sessions: 0. */
  pinnedCount: number;
}

const STATUS_RANK: Record<SessionStatus, number> = { running: 4, needs_input: 3, attention: 2, failed: 1, done: 0 };

function zoneFor(space: Space, level: Level, serverId: string, id: string, home: string): string | null {
  const zid = space.assign[level][itemKey(serverId, id)] ?? (serverId === home ? space.assign[level][id] : undefined);
  if (!zid) return null;
  return space.zones.some((z) => z.id === zid && z.level === level) ? zid : null;
}

/** Rows the current person may see: their own items plus system items, never other people's. */
export function buildRows(level: Level, dir: Directory, space: Space, home: string): Row[] {
  const pinnedSet = new Set(space.pinned);
  const isPinned = (serverId: string, id: string) => pinnedSet.has(itemKey(serverId, id)) || (serverId === home && pinnedSet.has(id));
  const labels = new Map(dir.hosts.map((h) => [h.serverId, h.label]));
  const labelOf = (serverId: string) => labels.get(serverId) ?? serverId;
  if (level === "session") {
    const agentsByWs = new Map<string, AgentRow[]>();
    for (const a of dir.agents) {
      const k = itemKey(a.serverId, a.workspaceId);
      const list = agentsByWs.get(k) ?? [];
      list.push({ id: a.id, title: a.title, status: a.status, activityAt: a.activityAt, attention: a.requiresAttention });
      agentsByWs.set(k, list);
    }
    const rows: Row[] = [];
    for (const w of dir.workspaces) {
      const own = ownership(w.directory || w.projectRoot, scopesFor(space, w.serverId, home));
      if (own === "other") continue;
      const key = itemKey(w.serverId, w.id);
      const agents = (agentsByWs.get(key) ?? []).sort((x, y) => (y.activityAt ?? 0) - (x.activityAt ?? 0));
      rows.push({
        level, key, serverId: w.serverId, hostLabel: labelOf(w.serverId),
        id: w.id, name: w.title, sub: w.projectName, projectId: w.projectId,
        zoneId: zoneFor(space, level, w.serverId, w.id, home), pinned: isPinned(w.serverId, w.id), status: w.status,
        activityAt: w.activityAt, system: own === "system", branch: w.branch, agents, count: agents.length, pinnedCount: 0,
      });
    }
    return rows;
  }
  const wsByProject = new Map<string, WorkspaceInput[]>();
  for (const w of dir.workspaces) {
    const k = itemKey(w.serverId, w.projectId);
    const list = wsByProject.get(k) ?? [];
    list.push(w);
    wsByProject.set(k, list);
  }
  const rows: Row[] = [];
  for (const p of dir.projects) {
    const own = ownership(p.rootPath, scopesFor(space, p.serverId, home));
    if (own === "other") continue;
    const key = itemKey(p.serverId, p.id);
    const wss = wsByProject.get(key) ?? [];
    let status: SessionStatus = "done";
    let activityAt: number | null = null;
    for (const w of wss) {
      if (STATUS_RANK[w.status] > STATUS_RANK[status]) status = w.status;
      if (w.activityAt !== null && (activityAt === null || w.activityAt > activityAt)) activityAt = w.activityAt;
    }
    rows.push({
      level, key, serverId: p.serverId, hostLabel: labelOf(p.serverId),
      id: p.id, name: p.name, sub: p.rootPath, projectId: p.id,
      zoneId: zoneFor(space, level, p.serverId, p.id, home), pinned: isPinned(p.serverId, p.id), status, activityAt,
      system: own === "system", branch: null, agents: [], count: wss.length,
      pinnedCount: wss.filter((w) => isPinned(w.serverId, w.id)).length,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Views.
// ---------------------------------------------------------------------------

export type SmartView = "all" | "active" | "pinned" | "recent" | "unzoned" | "system";
const HOUR = 3_600_000;

export function isActive(row: Row, now: number, activeHours: number): boolean {
  if (row.status === "running" || row.status === "needs_input" || row.status === "attention") return true;
  return row.activityAt !== null && now - row.activityAt <= activeHours * HOUR;
}

export function inView(row: Row, view: SmartView, now: number, space: Space): boolean {
  if (view === "system") return row.system;
  if (row.system) return false;
  switch (view) {
    case "all": return true;
    case "active": return isActive(row, now, space.activeHours);
    case "pinned": return row.pinned;
    case "recent": return row.activityAt !== null && now - row.activityAt <= 7 * 24 * HOUR;
    case "unzoned": return row.zoneId === null;
  }
}

export function matchesQuery(row: Row, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${row.name} ${row.sub} ${row.hostLabel} ${row.branch ?? ""} ${row.agents.map((a) => a.title).join(" ")}`.toLowerCase().includes(q);
}

/** Followed first, then most recent activity, then name. */
export function sortRows(rows: Row[]): Row[] {
  return rows.slice().sort((a, b) =>
    Number(b.pinned) - Number(a.pinned) || (b.activityAt ?? 0) - (a.activityAt ?? 0) || a.name.localeCompare(b.name, "zh"));
}

const ATTENTION_RANK: Record<SessionStatus, number> = { running: 3, needs_input: 2, attention: 2, failed: 1, done: 0 };

/** The 我的关注 tab: followed sessions, live ones first, then most recent activity. */
export function followingRows(rows: Row[]): Row[] {
  return rows
    .filter((r) => r.level === "session" && r.pinned)
    .sort((a, b) => ATTENTION_RANK[b.status] - ATTENTION_RANK[a.status] || (b.activityAt ?? 0) - (a.activityAt ?? 0) || a.name.localeCompare(b.name, "zh"));
}

/** One folder in the 我的关注 tree: a project and the sessions shown under it. */
export interface FollowNode {
  /** `serverId|projectId`. */
  key: string;
  serverId: string;
  hostLabel: string;
  projectId: string;
  name: string;
  /** The project row when the project is in the user's scope. */
  project: Row | null;
  /** The project itself is followed: all its sessions are listed. */
  followed: boolean;
  sessions: Row[];
  /** Sessions shown here that are running or waiting for input. */
  live: number;
  activityAt: number | null;
}

const LIVE_STATUS: ReadonlySet<SessionStatus> = new Set(["running", "needs_input", "attention"]);
export const isLiveStatus = (s: SessionStatus) => LIVE_STATUS.has(s);

function bySessionPriority(a: Row, b: Row): number {
  return Number(isLiveStatus(b.status)) - Number(isLiveStatus(a.status)) || (b.activityAt ?? 0) - (a.activityAt ?? 0) || a.name.localeCompare(b.name, "zh");
}

/**
 * The 我的关注 tree. A followed project lists all its sessions; a project that is not followed
 * appears only as the folder of its followed sessions. Nothing else is shown.
 */
export function followingTree(sessions: Row[], projects: Row[]): FollowNode[] {
  const nodes = new Map<string, FollowNode>();
  const projectRows = new Map(projects.filter((p) => !p.system).map((p) => [p.key, p]));
  const node = (serverId: string, projectId: string, fallback: Row): FollowNode => {
    const key = itemKey(serverId, projectId);
    let n = nodes.get(key);
    if (!n) {
      const project = projectRows.get(key) ?? null;
      n = {
        key, serverId, projectId, hostLabel: fallback.hostLabel, project,
        name: project?.name ?? fallback.sub, followed: project?.pinned ?? false,
        sessions: [], live: 0, activityAt: null,
      };
      nodes.set(key, n);
    }
    return n;
  };
  for (const p of projectRows.values()) if (p.pinned) node(p.serverId, p.id, p);
  for (const s of sessions) {
    if (s.system) continue;
    const key = itemKey(s.serverId, s.projectId);
    const parentFollowed = projectRows.get(key)?.pinned ?? false;
    if (!s.pinned && !parentFollowed) continue;
    node(s.serverId, s.projectId, s).sessions.push(s);
  }
  const out = [...nodes.values()];
  for (const n of out) {
    n.sessions.sort(bySessionPriority);
    n.live = n.sessions.filter((s) => isLiveStatus(s.status)).length;
    n.activityAt = n.sessions.reduce<number | null>((m, s) => (s.activityAt !== null && (m === null || s.activityAt > m) ? s.activityAt : m), n.project?.activityAt ?? null);
  }
  return out.sort((a, b) => b.live - a.live || (b.activityAt ?? 0) - (a.activityAt ?? 0) || a.name.localeCompare(b.name, "zh"));
}

export interface TreeFilter { live?: boolean; projectKey?: string | null; query?: string }

/** Filters the tree; a project whose name matches the query keeps all its listed sessions. */
export function filterTree(nodes: FollowNode[], f: TreeFilter): FollowNode[] {
  const q = (f.query ?? "").trim().toLowerCase();
  const out: FollowNode[] = [];
  for (const n of nodes) {
    if (f.projectKey !== undefined && f.projectKey !== null && n.key !== f.projectKey) continue;
    if (f.projectKey === null) continue;
    let sessions = f.live ? n.sessions.filter((s) => isLiveStatus(s.status)) : n.sessions;
    const nameHit = q !== "" && `${n.name} ${n.hostLabel}`.toLowerCase().includes(q);
    if (q && !nameHit) sessions = sessions.filter((s) => matchesQuery(s, q));
    if (f.live && sessions.length === 0) continue;
    if (q && !nameHit && sessions.length === 0) continue;
    out.push({ ...n, sessions });
  }
  return out;
}

/** What the header button counts: followed projects plus followed sessions. */
export function followCount(nodes: FollowNode[]): number {
  let n = 0;
  for (const node of nodes) n += (node.followed ? 1 : 0) + node.sessions.filter((s) => s.pinned).length;
  return n;
}

/** Which registrations to add and remove so the set of ids matches `next`, keeping existing ones. */
export function diffIds(existing: Iterable<string>, next: Iterable<string>): { add: string[]; remove: string[] } {
  const have = new Set(existing);
  const want = new Set(next);
  return { add: [...want].filter((id) => !have.has(id)), remove: [...have].filter((id) => !want.has(id)) };
}

export interface Group {
  zone: Zone | null;
  rows: Row[];
}

/** Zones in their saved order, then an "unzoned" group. */
export function groupByZone(rows: Row[], zones: Zone[]): Group[] {
  const groups: Group[] = zones.map((zone) => ({ zone, rows: sortRows(rows.filter((r) => r.zoneId === zone.id)) }));
  groups.push({ zone: null, rows: sortRows(rows.filter((r) => r.zoneId === null)) });
  return groups;
}

export function zonesOf(space: Space, level: Level): Zone[] {
  return space.zones.filter((z) => z.level === level);
}

// ---------------------------------------------------------------------------
// Edits. Every function returns a new Space; none mutate their input.
// ---------------------------------------------------------------------------

export function createZone(space: Space, level: Level, name: string, makeId: () => string): { space: Space; zone: Zone } {
  const count = zonesOf(space, level).length;
  const zone: Zone = { id: makeId(), level, name: name.trim().slice(0, 40) || "新区域", color: ZONE_COLORS[count % ZONE_COLORS.length]! };
  return { space: { ...space, zones: [...space.zones, zone] }, zone };
}

export function updateZone(space: Space, zoneId: string, patch: Partial<Pick<Zone, "name" | "color">>): Space {
  return {
    ...space,
    zones: space.zones.map((z) => (z.id === zoneId ? { ...z, ...patch, name: (patch.name ?? z.name).trim().slice(0, 40) || z.name } : z)),
  };
}

/** Removing a zone sends its items back to "unzoned". */
export function deleteZone(space: Space, zoneId: string): Space {
  const strip = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([, z]) => z !== zoneId));
  return {
    ...space,
    zones: space.zones.filter((z) => z.id !== zoneId),
    assign: { project: strip(space.assign.project), session: strip(space.assign.session) },
  };
}

/** Moves a zone one step up (-1) or down (+1) among zones of the same level. */
export function moveZone(space: Space, zoneId: string, dir: -1 | 1): Space {
  const zone = space.zones.find((z) => z.id === zoneId);
  if (!zone) return space;
  const same = zonesOf(space, zone.level);
  const i = same.findIndex((z) => z.id === zoneId);
  const j = i + dir;
  if (j < 0 || j >= same.length) return space;
  const a = space.zones.indexOf(same[i]!);
  const b = space.zones.indexOf(same[j]!);
  const zones = space.zones.slice();
  [zones[a], zones[b]] = [zones[b]!, zones[a]!];
  return { ...space, zones };
}

/** Assigns item keys to a zone, or clears them with null. A zone of another level is rejected. */
export function assign(space: Space, level: Level, ids: readonly string[], zoneId: string | null): Space {
  if (zoneId !== null && !space.zones.some((z) => z.id === zoneId && z.level === level)) return space;
  const next = { ...space.assign[level] };
  for (const id of ids) {
    if (zoneId === null) delete next[id];
    else next[id] = zoneId;
  }
  return { ...space, assign: { ...space.assign, [level]: next } };
}

export function setPinned(space: Space, ids: readonly string[], value: boolean): Space {
  const set = new Set(space.pinned);
  for (const id of ids) {
    if (value) set.add(id);
    else set.delete(id);
  }
  return { ...space, pinned: [...set] };
}

function storedKeys(space: Space): string[] {
  return [...new Set([...Object.keys(space.assign.project), ...Object.keys(space.assign.session), ...space.pinned])];
}

/**
 * Stored keys that point at items their host no longer lists. Keys on hosts that are offline or
 * failed to load are never stale: an unreachable laptop must not lose its zones.
 */
export function staleIds(space: Space, dir: Directory, home: string): string[] {
  const loaded = new Set(dir.hosts.filter((h) => h.loaded).map((h) => h.serverId));
  const known = new Set([
    ...dir.projects.map((p) => itemKey(p.serverId, p.id)),
    ...dir.workspaces.map((w) => itemKey(w.serverId, w.id)),
  ]);
  return storedKeys(space).filter((k) => {
    const { serverId, id } = parseKey(k, home);
    return loaded.has(serverId) && !known.has(itemKey(serverId, id));
  });
}

/** Stored keys per host that is not loaded right now, so the UI can say what is out of reach. */
export function unreachableCounts(space: Space, dir: Directory, home: string): Map<string, number> {
  const loaded = new Set(dir.hosts.filter((h) => h.loaded).map((h) => h.serverId));
  const counts = new Map<string, number>();
  for (const k of storedKeys(space)) {
    const { serverId } = parseKey(k, home);
    if (!loaded.has(serverId)) counts.set(serverId, (counts.get(serverId) ?? 0) + 1);
  }
  return counts;
}

export function dropIds(space: Space, ids: readonly string[]): Space {
  const gone = new Set(ids);
  const keep = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).filter(([id]) => !gone.has(id)));
  return {
    ...space,
    assign: { project: keep(space.assign.project), session: keep(space.assign.session) },
    pinned: space.pinned.filter((id) => !gone.has(id)),
  };
}

export function cleanScopes(scopes: readonly string[]): string[] {
  return [...new Set(scopes.map(normalizePrefix).filter((s) => s.startsWith("/")))];
}

/** Sets the "mine" prefixes of one host. */
export function setScopes(space: Space, serverId: string, scopes: readonly string[]): Space {
  return { ...space, hostScopes: { ...space.hostScopes, [serverId]: cleanScopes(scopes) } };
}

/** Distinct non-system project roots on one host, for the scope picker. */
export function suggestScopes(dir: Directory, serverId: string): string[] {
  return [...new Set(dir.projects.filter((p) => p.serverId === serverId).map((p) => p.rootPath).filter((p) => p.startsWith("/") && !isSystemPath(p)))].sort();
}

// ---------------------------------------------------------------------------
// Formatting.
// ---------------------------------------------------------------------------

export function relativeTime(at: number | null, now: number): string {
  if (at === null) return "";
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 2) return "刚刚";
  if (m < 60) return `${m} 分钟前`;
  if (m < 60 * 24) return `${Math.round(m / 60)} 小时前`;
  return `${Math.round(m / 1440)} 天前`;
}

export const STATUS_LABEL: Record<SessionStatus, string> = {
  running: "运行中",
  needs_input: "等待输入",
  attention: "需要关注",
  failed: "失败",
  done: "",
};

export const VIEW_LABEL: Record<SmartView, string> = {
  all: "全部",
  active: "当前活跃",
  pinned: "我的关注",
  recent: "最近 7 天",
  unzoned: "未分区",
  system: "系统 / 协作",
};
