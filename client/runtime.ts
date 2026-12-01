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
