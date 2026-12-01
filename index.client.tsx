import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { FollowingPanel } from "./client/following";
import { OrganizeScreen } from "./client/organize";
import { IndexPanel } from "./client/panel";
import { bindRuntime } from "./client/runtime";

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
    bindRuntime(null);
    for (const cleanup of cleanups) cleanup();
  };
}
