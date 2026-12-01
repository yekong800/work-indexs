import type { AgentInput, ProjectInput, SessionStatus, WorkspaceInput } from "./logic";

/** Defensive readers for Paseo directory entries; unknown or missing fields never throw. */
type Obj = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const time = (v: unknown): number | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
};
const STATUSES: readonly SessionStatus[] = ["running", "needs_input", "attention", "failed", "done"];

export function toProject(raw: unknown, serverId: string): ProjectInput | null {
  const p = raw as Obj;
  const id = str(p.projectId);
  const rootPath = str(p.projectRootPath);
  if (!id || !rootPath || str(p.archivedAt)) return null;
  return { serverId, id, rootPath, name: str(p.projectCustomName) ?? str(p.projectDisplayName) ?? rootPath.split("/").pop() ?? id };
}

export function toWorkspace(raw: unknown, serverId: string): WorkspaceInput | null {
  const w = raw as Obj;
  const id = str(w.id);
  const projectId = str(w.projectId);
  if (!id || !projectId || w.internal === true || w.background === true || str(w.archivingAt) || str(w.archivedAt)) return null;
  const status = STATUSES.includes(w.status as SessionStatus) ? (w.status as SessionStatus) : "done";
  const git = (w.gitRuntime ?? null) as Obj | null;
  const projectRoot = str(w.projectRootPath) ?? "";
  return {
    serverId, id, projectId, projectRoot, status,
    projectName: str(w.projectCustomName) ?? str(w.projectDisplayName) ?? projectRoot.split("/").pop() ?? projectId,
    directory: str(w.workspaceDirectory) ?? str(w.directory) ?? projectRoot,
    title: str(w.title) ?? str(w.name) ?? id,
    activityAt: time(w.activityAt) ?? time(w.lastUserMessageAt) ?? time(w.statusEnteredAt) ?? time(w.createdAt),
    branch: git ? str(git.currentBranch) : null,
  };
}

export function toAgent(entry: unknown, serverId: string): AgentInput | null {
  const a = (((entry as Obj).agent ?? entry) as Obj);
  const id = str(a.id);
  const workspaceId = str(a.workspaceId);
  if (!id || !workspaceId || str(a.archivedAt) || a.internal === true || a.background === true) return null;
  return {
    serverId, id, workspaceId,
    title: str(a.title) ?? "未命名会话",
    status: str(a.status) ?? str(a.lastStatus) ?? "idle",
    activityAt: time(a.lastActivityAt) ?? time(a.updatedAt),
    requiresAttention: a.requiresAttention === true,
  };
}

