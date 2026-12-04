import type { PluginClientContext, PluginOpenScreenInput } from "@getpaseo/plugin/client";

/** Panels and screens get no client context; the capabilities they need are kept here. */
let openScreenRef: ((input: PluginOpenScreenInput) => void) | null = null;
let openPanelRef: PluginClientContext["openPanel"] | null = null;

export function bindRuntime(client: PluginClientContext | null): void {
  openScreenRef = client ? (input) => client.openScreen(input) : null;
  openPanelRef = client ? (id, options) => client.openPanel(id, options) : null;
}

export function openOrganize(spaceId: string): void {
  openScreenRef?.({ screenId: "organize", params: { space: spaceId } });
}

type Navigation = {
  openWorkspace(input: { workspaceId: string; serverId?: string }): void;
  openAgent(input: { agentId: string; serverId?: string }): void;
} | undefined;

/**
 * Header popovers receive no navigation prop in Paseo 0.15. Panels and screens do, so every one of
 * them records the navigation it was given and popovers borrow the latest.
 */
let navigationRef: Navigation;
export function rememberNavigation(navigation: Navigation): void {
  if (navigation) navigationRef = navigation;
}
export function rememberedNavigation(): Navigation {
  return navigationRef;
}

/** Opens 我的关注 as a tab in the Explorer of a workspace on the plugin's host. */
export function openFollowingPanel(workspaceId: string): void {
  try {
    openPanelRef?.("following", { workspaceId, location: "explorer" });
  } catch {
    // Older clients without explorer panels simply skip this.
  }
}

/**
 * Explorer tabs belong to each workspace, so after a jump the index would disappear. Re-open it
 * in the target workspace to keep switching from the side.
 */
function keepPanel(workspaceId: string, panelId: string): void {
  if (!openPanelRef) return;
  setTimeout(() => {
    try {
      openPanelRef?.(panelId, { workspaceId, location: "explorer" });
    } catch {
      // Older clients without explorer panels simply skip this.
    }
  }, 250);
}

export interface Target { serverId: string; home: string }

/** Opens a workspace on its own host. The panel follows only on the plugin's host, where it exists. */
export function jumpToWorkspace(navigation: Navigation, workspaceId: string, target: Target, panelId = "index"): void {
  if (!navigation) return;
  navigation.openWorkspace({ workspaceId, serverId: target.serverId });
  if (target.serverId === target.home) keepPanel(workspaceId, panelId);
}

export function jumpToAgent(navigation: Navigation, agentId: string, workspaceId: string, target: Target, panelId = "index"): void {
  if (!navigation) return;
  navigation.openAgent({ agentId, serverId: target.serverId });
  if (target.serverId === target.home) keepPanel(workspaceId, panelId);
}

/**
 * Jump used by surfaces without a navigation prop. Prefers a remembered navigation; without one it
 * opens the 我的关注 tab in the target workspace, which brings that workspace forward on its host.
 */
export function jumpFromPopover(workspaceId: string, target: Target, agentId?: string): boolean {
  const navigation = rememberedNavigation();
  if (navigation) {
    if (agentId) jumpToAgent(navigation, agentId, workspaceId, target, "following");
    else jumpToWorkspace(navigation, workspaceId, target, "following");
    return true;
  }
  if (target.serverId !== target.home || !openPanelRef) return false;
  openFollowingPanel(workspaceId);
  return true;
}

type LabelSink = { update(patch: { label?: string }): void };
const headerSinks = new Map<string, LabelSink>();
const headerLabels = new Map<string, string>();

export function registerHeaderSink(workspaceId: string, sink: LabelSink | null): void {
  if (sink) headerSinks.set(workspaceId, sink);
  else { headerSinks.delete(workspaceId); headerLabels.delete(workspaceId); }
}

/** Puts the follow count into a header button's label; skips no-op updates. */
export function setHeaderCount(workspaceId: string, count: number): void {
  const label = count > 0 ? `我的关注 ${count}` : "我的关注";
  if (headerLabels.get(workspaceId) === label) return;
  headerLabels.set(workspaceId, label);
  headerSinks.get(workspaceId)?.update({ label });
}
