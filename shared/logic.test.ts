import { describe, expect, it } from "vitest";
import {
  assign, buildRows, createZone, deleteZone, diffIds, dropIds, filterTree, followCount, followingRows, followingTree, groupByZone, inView, itemKey, matchesPrefix, matchesQuery,
  moveZone, normalizeSpace, ownership, parseKey, relativeTime, setPinned, setScopes, sortRows, staleIds,
  unreachableCounts, updateZone, zonesOf, type Directory,
} from "./logic";
import { emptySpace, IndexDocSchema, SpaceSchema, type Space } from "./model";

const Y = "/Users/me/work";
const HOME = "srv_desktop";
const LAPTOP = "srv_laptop";
const NOW = Date.UTC(2026, 10, 27, 12);
const H = 3_600_000;
const k = (id: string, s = HOME) => itemKey(s, id);

function dir(): Directory {
  const ws = (id: string, projectId: string, root: string, title: string, status: "running" | "done", activityAt: number, serverId = HOME, branch: string | null = null) =>
    ({ serverId, id, projectId, projectName: root.split("/").pop()!, projectRoot: root, directory: root, title, status, activityAt, branch });
  return {
    hosts: [
      { serverId: HOME, label: "desktop", online: true, loaded: true, error: null },
      { serverId: LAPTOP, label: "MacBook", online: true, loaded: true, error: null },
    ],
    projects: [
      { serverId: HOME, id: "p1", name: "team-workflow", rootPath: `${Y}/team-workflow` },
      { serverId: HOME, id: "p2", name: "shop-app", rootPath: "/Users/me/projects/shop-app" },
      { serverId: HOME, id: "p3", name: "someone-else", rootPath: "/Users/other/projects/theirs" },
      { serverId: HOME, id: "p4", name: "collab", rootPath: "/Users/me/.paseo/plugin-data/team-work/x" },
      { serverId: LAPTOP, id: "p1", name: "laptop-notes", rootPath: "/Users/me/notes" },
    ],
    workspaces: [
      ws("w1", "p1", `${Y}/team-workflow`, "PRD 评审", "running", NOW - 60_000, HOME, "main"),
      ws("w2", "p1", `${Y}/team-workflow`, "DAG 实现", "done", NOW - 30 * H),
      ws("w3", "p2", "/Users/me/projects/shop-app", "首页改版", "done", NOW - 10 * 24 * H),
      ws("w4", "p3", "/Users/other/projects/theirs", "别人的", "running", NOW),
      ws("w5", "p4", "/Users/me/.paseo/plugin-data/team-work/x", "协作", "done", NOW),
      // Same raw id on another host must stay a different item.
      ws("w1", "p1", "/Users/me/notes", "周报", "done", NOW - 2 * H, LAPTOP),
    ],
    agents: [
      { serverId: HOME, id: "a1", workspaceId: "w1", title: "整理第 3 章", status: "running", activityAt: NOW - 60_000, requiresAttention: false },
      { serverId: HOME, id: "a2", workspaceId: "w1", title: "拆里程碑", status: "idle", activityAt: NOW - 2 * H, requiresAttention: false },
      { serverId: LAPTOP, id: "a3", workspaceId: "w1", title: "写周报", status: "idle", activityAt: NOW - 2 * H, requiresAttention: false },
    ],
  };
}

function mySpace(): Space {
  return setScopes(emptySpace("我"), HOME, [Y, "/Users/me/projects/shop-app/"]);
}
const rows = (level: "session" | "project", s: Space, d = dir()) => buildRows(level, d, s, HOME);

let n = 0;
const makeId = () => `z${++n}`;

describe("model", () => {
  it("parses an empty document with defaults", () => {
    expect(IndexDocSchema.parse({})).toEqual({ spaces: {}, lastSpace: null });
    const s = SpaceSchema.parse({ name: "a" });
    expect(s.assign).toEqual({ project: {}, session: {} });
    expect(s.hostScopes).toEqual({});
    expect(s.hideSystem).toBe(true);
  });
});

describe("keys", () => {
  it("qualifies ids by host and reads bare ids as the home host", () => {
    expect(itemKey(HOME, "w1")).toBe("srv_desktop|w1");
    expect(parseKey("srv_laptop|w1", HOME)).toEqual({ serverId: LAPTOP, id: "w1" });
    expect(parseKey("w1", HOME)).toEqual({ serverId: HOME, id: "w1" });
  });
  it("migrates single-host data to qualified keys and per-host scopes", () => {
    const legacy = SpaceSchema.parse({ name: "旧", scopes: [Y], pinned: ["w2"], zones: [{ id: "z", level: "session", name: "x", color: "#fff" }], assign: { project: {}, session: { w1: "z" } } });
    const s = normalizeSpace(legacy, HOME);
    expect(s.assign.session).toEqual({ [k("w1")]: "z" });
    expect(s.pinned).toEqual([k("w2")]);
    expect(s.hostScopes).toEqual({ [HOME]: [Y] });
    expect(s.scopes).toEqual([]);
    expect(normalizeSpace(s, HOME)).toBe(s);
  });
  it("still reads legacy keys before the first edit", () => {
    const legacy = SpaceSchema.parse({ name: "旧", pinned: ["w2"], zones: [{ id: "z", level: "session", name: "x", color: "#fff" }], assign: { project: {}, session: { w1: "z" } } });
    const r = rows("session", legacy);
    expect(r.find((x) => x.key === k("w1"))!.zoneId).toBe("z");
    expect(r.find((x) => x.key === k("w2"))!.pinned).toBe(true);
    // The laptop's w1 is a different item and is not touched by the legacy key.
    expect(r.find((x) => x.key === k("w1", LAPTOP))!.zoneId).toBeNull();
  });
});

describe("ownership", () => {
  it("matches whole path segments only", () => {
    expect(matchesPrefix(`${Y}/team-workflow`, Y)).toBe(true);
    expect(matchesPrefix(Y, `${Y}/`)).toBe(true);
    expect(matchesPrefix(`${Y}2/x`, Y)).toBe(false);
  });
  it("classifies system, mine and other", () => {
    expect(ownership("/Users/me/.paseo/plugin-data/x", [Y])).toBe("system");
    expect(ownership(`${Y}/a`, [Y])).toBe("mine");
    expect(ownership("/Users/other/projects/theirs", [Y])).toBe("other");
    expect(ownership("/anything", [])).toBe("mine");
  });
  it("keeps scopes per host", () => {
    let s = setScopes(emptySpace(), HOME, [`${Y}/`, Y, "relative"]);
    expect(s.hostScopes[HOME]).toEqual([Y]);
    // No scopes on the laptop: everything there counts as mine.
    expect(rows("session", s).filter((r) => r.serverId === LAPTOP)).toHaveLength(1);
    s = setScopes(s, LAPTOP, ["/Users/me/elsewhere"]);
    expect(rows("session", s).filter((r) => r.serverId === LAPTOP)).toHaveLength(0);
  });
});

describe("buildRows", () => {
  it("merges hosts, hides other people's sessions and marks system ones", () => {
    const r = rows("session", mySpace());
    expect(r.map((x) => x.key).sort()).toEqual([k("w1", LAPTOP), k("w1"), k("w2"), k("w3"), k("w5")].sort());
    expect(r.find((x) => x.key === k("w5"))!.system).toBe(true);
    expect(r.find((x) => x.key === k("w1"))!.agents.map((a) => a.id)).toEqual(["a1", "a2"]);
    expect(r.find((x) => x.key === k("w1", LAPTOP))!.agents.map((a) => a.id)).toEqual(["a3"]);
    expect(r.find((x) => x.key === k("w1", LAPTOP))!.hostLabel).toBe("MacBook");
  });
  it("aggregates project status and stars per host", () => {
    const r = rows("project", setPinned(mySpace(), [k("w1"), k("w2"), k("w1", LAPTOP)], true));
    const p1 = r.find((x) => x.key === k("p1"))!;
    expect(p1.status).toBe("running");
    expect(p1.count).toBe(2);
    expect(p1.pinnedCount).toBe(2);
    expect(r.find((x) => x.key === k("p1", LAPTOP))!.pinnedCount).toBe(1);
    expect(r.some((x) => x.id === "p3")).toBe(false);
  });
  it("ignores assignments to deleted zones", () => {
    const s = { ...mySpace(), assign: { project: {}, session: { [k("w1")]: "missing" } } };
    expect(rows("session", s).find((r) => r.key === k("w1"))!.zoneId).toBeNull();
  });
});

describe("views", () => {
  it("filters by smart view and keeps system rows out of normal views", () => {
    const s = setPinned(mySpace(), [k("w3")], true);
    const r = rows("session", s);
    const ids = (v: Parameters<typeof inView>[1]) => r.filter((x) => inView(x, v, NOW, s)).map((x) => x.key).sort();
    expect(ids("all")).toEqual([k("w1", LAPTOP), k("w1"), k("w2"), k("w3")].sort());
    expect(ids("active")).toEqual([k("w1", LAPTOP), k("w1")].sort());
    expect(ids("pinned")).toEqual([k("w3")]);
    expect(ids("unzoned")).toHaveLength(4);
    expect(ids("system")).toEqual([k("w5")]);
  });
  it("searches names, projects, hosts and agent titles", () => {
    const r = rows("session", mySpace());
    expect(r.filter((x) => matchesQuery(x, "里程碑")).map((x) => x.key)).toEqual([k("w1")]);
    expect(r.filter((x) => matchesQuery(x, "macbook")).map((x) => x.key)).toEqual([k("w1", LAPTOP)]);
  });
  it("sorts stars first, then recent activity", () => {
    const r = rows("session", setPinned(mySpace(), [k("w3")], true)).filter((x) => !x.system);
    expect(sortRows(r).map((x) => x.key)).toEqual([k("w3"), k("w1"), k("w1", LAPTOP), k("w2")]);
  });
});

describe("following", () => {
  it("lists followed sessions across hosts, live ones first", () => {
    const s = setPinned(mySpace(), [k("w2"), k("w1"), k("w1", LAPTOP), k("p1")], true);
    expect(followingRows(rows("session", s)).map((r) => r.key)).toEqual([k("w1"), k("w1", LAPTOP), k("w2")]);
    // Project rows are never listed in the tab.
    expect(followingRows(rows("project", s))).toEqual([]);
  });
});

describe("followingTree", () => {
  it("lists followed projects with all sessions and other projects only as folders of followed sessions", () => {
    // p1 followed (w1, w2 listed); laptop w1 followed alone; w3 (p2) not followed -> p2 absent.
    const s = setPinned(mySpace(), [k("p1"), k("w1", LAPTOP)], true);
    const tree = followingTree(rows("session", s), rows("project", s));
    expect(tree.map((n) => [n.key, n.followed, n.sessions.map((r) => r.key)])).toEqual([
      [k("p1"), true, [k("w1"), k("w2")]],
      [k("p1", LAPTOP), false, [k("w1", LAPTOP)]],
    ]);
    expect(tree[0]!.live).toBe(1);
    expect(tree[1]!.name).toBe("laptop-notes");
    expect(followCount(tree)).toBe(2);
  });
  it("shows a followed project with no sessions and never system rows", () => {
    const s = setPinned(mySpace(), [k("p2"), k("w5")], true);
    const tree = followingTree(rows("session", s), rows("project", s));
    expect(tree.map((n) => [n.key, n.sessions.map((r) => r.key)])).toEqual([[k("p2"), [k("w3")]]]);
  });
  it("filters by live status, project and query", () => {
    const s = setPinned(mySpace(), [k("p1"), k("w1", LAPTOP), k("w3")], true);
    const tree = followingTree(rows("session", s), rows("project", s));
    expect(filterTree(tree, { live: true }).map((n) => [n.key, n.sessions.length])).toEqual([[k("p1"), 1]]);
    expect(filterTree(tree, { projectKey: k("p2") }).map((n) => n.key)).toEqual([k("p2")]);
    expect(filterTree(tree, { projectKey: null })).toEqual([]);
    expect(filterTree(tree, { query: "DAG" }).map((n) => [n.key, n.sessions.map((r) => r.key)])).toEqual([[k("p1"), [k("w2")]]]);
    expect(filterTree(tree, { query: "team-workflow" })[0]!.sessions).toHaveLength(2);
  });
});

describe("diffIds", () => {
  it("adds new ids and removes gone ones without touching the rest", () => {
    expect(diffIds(["a", "b"], ["b", "c", "c"])).toEqual({ add: ["c"], remove: ["a"] });
    expect(diffIds([], [])).toEqual({ add: [], remove: [] });
  });
});

describe("zone edits", () => {
  it("creates, renames, reorders and deletes zones", () => {
    let s = mySpace();
    const a = createZone(s, "session", "跟进中", makeId); s = a.space;
    const b = createZone(s, "session", "待验收", makeId); s = b.space;
    const c = createZone(s, "project", "主力", makeId); s = c.space;
    expect(zonesOf(s, "session").map((z) => z.name)).toEqual(["跟进中", "待验收"]);
    s = moveZone(s, b.zone.id, -1);
    expect(zonesOf(s, "session").map((z) => z.name)).toEqual(["待验收", "跟进中"]);
    expect(moveZone(s, b.zone.id, -1)).toBe(s);
    s = updateZone(s, a.zone.id, { name: "  进行  " });
    expect(s.zones.find((z) => z.id === a.zone.id)!.name).toBe("进行");
    s = assign(s, "session", [k("w1"), k("w1", LAPTOP)], a.zone.id);
    s = deleteZone(s, a.zone.id);
    expect(s.assign.session).toEqual({});
    expect(zonesOf(s, "project")).toHaveLength(1);
  });
  it("lets one zone hold sessions from several hosts", () => {
    let s = mySpace();
    const z = createZone(s, "session", "跟进中", makeId); s = z.space;
    s = assign(s, "session", [k("w2"), k("w1", LAPTOP)], z.zone.id);
    const groups = groupByZone(rows("session", s).filter((r) => !r.system), zonesOf(s, "session"));
    expect(groups[0]!.rows.map((r) => r.hostLabel).sort()).toEqual(["MacBook", "desktop"]);
  });
  it("rejects assigning to a zone of another level", () => {
    let s = mySpace();
    const p = createZone(s, "project", "主力", makeId); s = p.space;
    expect(assign(s, "session", [k("w1")], p.zone.id)).toBe(s);
  });
});

describe("stale and unreachable", () => {
  it("finds stale keys only on hosts that loaded", () => {
    let s = mySpace();
    const z = createZone(s, "session", "x", makeId); s = z.space;
    s = assign(s, "session", [k("w1"), k("gone"), k("w9", "srv_offline"), k("gone", LAPTOP)], z.zone.id);
    s = setPinned(s, [k("gone2"), k("w2")], true);
    const d = dir();
    d.hosts.push({ serverId: "srv_offline", label: "旧电脑", online: false, loaded: false, error: null });
    expect(staleIds(s, d, HOME).sort()).toEqual([k("gone"), k("gone", LAPTOP), k("gone2")].sort());
    expect(unreachableCounts(s, d, HOME).get("srv_offline")).toBe(1);
    s = dropIds(s, staleIds(s, d, HOME));
    expect(Object.keys(s.assign.session).sort()).toEqual([k("w1"), k("w9", "srv_offline")].sort());
    expect(s.pinned).toEqual([k("w2")]);
  });
  it("treats a host that failed to load like an offline one", () => {
    let s = mySpace();
    const z = createZone(s, "session", "x", makeId); s = z.space;
    s = assign(s, "session", [k("w1", LAPTOP)], z.zone.id);
    const d = dir();
    d.hosts[1] = { ...d.hosts[1]!, loaded: false, error: "timeout" };
    d.workspaces = d.workspaces.filter((w) => w.serverId !== LAPTOP);
    expect(staleIds(s, d, HOME)).toEqual([]);
  });
});

describe("relativeTime", () => {
  it("formats in Chinese", () => {
    expect(relativeTime(null, NOW)).toBe("");
    expect(relativeTime(NOW - 30_000, NOW)).toBe("刚刚");
    expect(relativeTime(NOW - 5 * 60_000, NOW)).toBe("5 分钟前");
    expect(relativeTime(NOW - 3 * H, NOW)).toBe("3 小时前");
    expect(relativeTime(NOW - 50 * H, NOW)).toBe("2 天前");
  });
});
