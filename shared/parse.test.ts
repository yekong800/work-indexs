import { describe, expect, it } from "vitest";
import { toAgent, toProject, toWorkspace } from "./parse";

describe("toProject", () => {
  it("prefers the custom name and skips archived projects", () => {
    expect(toProject({ projectId: "p", projectRootPath: "/a/b", projectDisplayName: "b", projectCustomName: "我的" }, "s")).toEqual({ serverId: "s", id: "p", rootPath: "/a/b", name: "我的" });
    expect(toProject({ projectId: "p", projectRootPath: "/a/b" }, "s")!.name).toBe("b");
    expect(toProject({ projectId: "p", projectRootPath: "/a/b", archivedAt: "2026-01-01T00:00:00Z" }, "s")).toBeNull();
    expect(toProject({}, "s")).toBeNull();
  });
});

describe("toWorkspace", () => {
  const base = { id: "w", projectId: "p", projectRootPath: "/r", projectDisplayName: "r", name: "dir", status: "running" };
  it("reads title, status, branch and the freshest timestamp", () => {
    const w = toWorkspace({ ...base, title: "PRD", workspaceDirectory: "/r/sub", activityAt: "2026-11-27T10:00:00Z", gitRuntime: { currentBranch: "main" } }, "s")!;
    expect(w).toMatchObject({ id: "w", title: "PRD", directory: "/r/sub", status: "running", branch: "main", projectName: "r" });
    expect(w.activityAt).toBe(Date.parse("2026-11-27T10:00:00Z"));
  });
  it("falls back for missing fields and unknown status", () => {
    const w = toWorkspace({ ...base, status: "weird", createdAt: "2026-11-01T00:00:00Z" }, "s")!;
    expect(w.title).toBe("dir");
    expect(w.status).toBe("done");
    expect(w.directory).toBe("/r");
    expect(w.activityAt).toBe(Date.parse("2026-11-01T00:00:00Z"));
  });
  it("drops internal, background and archiving workspaces", () => {
    expect(toWorkspace({ ...base, internal: true }, "s")).toBeNull();
    expect(toWorkspace({ ...base, background: true }, "s")).toBeNull();
    expect(toWorkspace({ ...base, archivingAt: "2026-11-27T00:00:00Z" }, "s")).toBeNull();
  });
});

describe("toAgent", () => {
  it("accepts wrapped and bare entries and skips archived ones", () => {
    expect(toAgent({ agent: { id: "a", workspaceId: "w", title: "t", status: "running", lastActivityAt: "2026-11-27T00:00:00Z" } }, "s")).toMatchObject({ id: "a", workspaceId: "w", status: "running" });
    expect(toAgent({ id: "a", workspaceId: "w" }, "s")!.title).toBe("未命名会话");
    expect(toAgent({ id: "a", workspaceId: "w", archivedAt: "x" }, "s")).toBeNull();
    expect(toAgent({ id: "a" }, "s")).toBeNull();
  });
});
