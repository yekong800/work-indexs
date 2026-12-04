import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { FollowingHeaderIcon, FollowingPanel, FollowingPopover } from "./client/following";
import { diffIds } from "./shared/logic";
import { OrganizeScreen } from "./client/organize";
import { IndexPanel } from "./client/panel";
import { bindRuntime, registerHeaderSink } from "./client/runtime";

function IndexSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="LayoutGrid"
      label="工作索引"
      active={currentScreen?.screenId === "organize"}
      onPress={() => openScreen({ screenId: "organize" })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  bindRuntime(client);
  const headerButtons = new Map<string, { remove(): void }>();
  let releaseWorkspaceSubscription: (() => void) | null = null;
  let headerAlive = true;
  const workspaceIdOf = (entry: unknown): string | null => {
    const raw = ((entry as Record<string, unknown>).workspace ?? entry) as Record<string, unknown>;
    if (raw.internal === true || raw.background === true || raw.archivingAt || raw.archivedAt) return null;
    return typeof raw.id === "string" ? raw.id : typeof raw.workspaceId === "string" ? raw.workspaceId : null;
  };
  // Only add and remove what changed: removing a live button would close its open popover.
  const syncHeaders = (entries: unknown[]) => {
    const ids = entries.map(workspaceIdOf).filter((id): id is string => id !== null);
    const { add, remove } = diffIds(headerButtons.keys(), ids);
    for (const id of remove) {
      headerButtons.get(id)?.remove();
      headerButtons.delete(id);
      registerHeaderSink(id, null);
    }
    for (const workspaceId of add) {
      const registration = client.addHeaderButton({
        id: "following",
        workspaceId,
        button: { title: "我的关注", icon: FollowingHeaderIcon, label: "我的关注", behavior: { kind: "popover", Content: FollowingPopover } },
      });
      headerButtons.set(workspaceId, registration);
      registerHeaderSink(workspaceId, registration);
    }
  };
  const removeHeaders = () => {
    for (const [id, b] of headerButtons) { b.remove(); registerHeaderSink(id, null); }
    headerButtons.clear();
  };
  void client.paseo.workspaces.list({ subscribe: {}, page: { limit: 200 } } as never).then((result: any) => {
    if (!headerAlive) { void result.subscription?.release(); return; }
    const apply = (entries: unknown[]) => { if (headerAlive) syncHeaders(entries); };
    apply(result.entries ?? []);
    result.subscription?.subscribe({ snapshot: (snapshot: any) => apply(snapshot.entries ?? []), update: () => { void client.paseo.workspaces.list({ page: { limit: 200 } } as never).then((fresh: any) => apply(fresh.entries ?? [])); } });
    releaseWorkspaceSubscription = () => void result.subscription?.release();
  }).catch((error) => { if (headerAlive) console.error("[work-indexs] header button subscription failed", error); });
  const cleanups = [
    client.addWorkspacePanel({
      id: "index",
      title: "工作索引",
      icon: "LayoutGrid",
      locations: ["explorer", "workspace"],
      Component: IndexPanel,
    }),
    client.addWorkspacePanel({
      id: "following",
      title: "我的关注",
      icon: "Bookmark",
      locations: ["explorer", "workspace"],
      Component: FollowingPanel,
    }),
    client.addScreen({ id: "organize", title: "工作索引", Component: OrganizeScreen }),
    client.addSidebarHeaderItem({ id: "organize", title: "工作索引", Component: IndexSidebarItem }),
    client.addCommandCenterItem({
      id: "open-organize",
      title: "工作索引：整理区域",
      icon: "LayoutGrid",
      keywords: ["work index", "zone", "工作索引", "区域", "整理", "分区"],
      context: "global",
      onSelect({ openScreen }) {
        openScreen({ screenId: "organize" });
      },
    }),
    client.addCommandCenterItem({
      id: "open-following",
      title: "工作索引：我的关注",
      icon: "Bookmark",
      keywords: ["follow", "watch", "我的关注", "我关注", "关注", "收藏"],
      context: "workspace",
      onSelect({ openPanel }) {
        openPanel("following", { location: "explorer" });
      },
    }),
    client.addCommandCenterItem({
      id: "open-panel",
      title: "工作索引：在侧栏打开",
      icon: "PanelRight",
      keywords: ["work index", "zone", "工作索引", "区域", "面板"],
      context: "workspace",
      onSelect({ openPanel }) {
        openPanel("index", { location: "explorer" });
      },
    }),
  ];
  return () => {
    headerAlive = false;
    releaseWorkspaceSubscription?.();
    bindRuntime(null);
    removeHeaders();
    for (const cleanup of cleanups) cleanup();
  };
}
