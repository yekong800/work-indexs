import { Icon } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import type { FollowNode, Row } from "../shared/logic";
import type { Zone } from "../shared/model";
import { FOLLOW_COLOR, FollowIcon } from "./icons";
import { ItemRow } from "./rows";
import type { Colors } from "./ui";

export interface FollowTreeProps {
  c: Colors;
  nodes: FollowNode[];
  now: number;
  currentKey?: string;
  compact: boolean;
  multiHost: boolean;
  collapsed: string[];
  expanded: string[];
  zoneOf(row: Row): Zone | null;
  onToggleCollapse(key: string): void;
  onToggleExpand(key: string): void;
  onOpen(row: Row, agentId?: string): void;
  onMenu(row: Row): void;
  onToggleSession(row: Row): void;
  onToggleProject(node: FollowNode): void;
}

/** 我的关注 as folders: project, then its sessions. */
export function FollowTree(p: FollowTreeProps) {
  const { c } = p;
  return (
    <>
      {p.nodes.map((n) => {
        const closed = p.collapsed.includes(n.key);
        return (
          <View key={n.key} style={{ marginBottom: 2 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`项目 ${n.name}`}
              onPress={() => p.onToggleCollapse(n.key)}
              style={({ pressed }) => ({
                flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 6, paddingHorizontal: 6, borderRadius: 8,
                backgroundColor: pressed ? c.surface1 : "transparent",
              })}
            >
              <Icon name={closed ? "ChevronRight" : "ChevronDown"} size={13} color={c.foregroundMuted} />
              <Icon name={closed ? "Folder" : "FolderOpen"} size={15} color={n.followed ? FOLLOW_COLOR : c.foregroundMuted} />
              <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, fontWeight: "600", color: c.foreground }}>{n.name}</Text>
              {p.multiHost ? (
                <Text numberOfLines={1} style={{ fontSize: 10, color: c.foregroundMuted, borderWidth: 1, borderColor: c.border, borderRadius: 4, paddingHorizontal: 5, maxWidth: 90 }}>{n.hostLabel}</Text>
              ) : null}
              <Text style={{ fontSize: 11, color: c.foregroundMuted }}>{n.sessions.length}</Text>
              {n.live ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.statusSuccess }} />
                  <Text style={{ fontSize: 11, color: c.foregroundMuted }}>{n.live}</Text>
                </View>
              ) : null}
              <View style={{ flex: 1 }} />
              {n.project ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={n.followed ? `取消关注项目 ${n.name}` : `关注项目 ${n.name}`}
                  onPress={() => p.onToggleProject(n)}
                  hitSlop={6}
                  style={({ pressed }) => ({ padding: 4, borderRadius: 6, backgroundColor: pressed ? c.surface2 : n.followed ? `${FOLLOW_COLOR}1f` : "transparent" })}
                >
                  <FollowIcon on={n.followed} size={13} offColor={c.foregroundMuted} />
                </Pressable>
              ) : null}
            </Pressable>
            {closed ? null : n.sessions.length === 0 ? (
              <Text style={{ fontSize: 11, color: c.foregroundMuted, paddingLeft: 34, paddingBottom: 4 }}>这个项目还没有会话</Text>
            ) : (
              <View style={{ marginLeft: 14, borderLeftWidth: 1, borderLeftColor: c.border, paddingLeft: 4 }}>
                {n.sessions.map((r) => (
                  <ItemRow
                    key={r.key}
                    row={r}
                    c={c}
                    now={p.now}
                    current={r.key === p.currentKey}
                    compact={p.compact}
                    showZone
                    zone={p.zoneOf(r)}
                    hideProject
                    expanded={p.expanded.includes(r.key)}
                    onToggleExpand={() => p.onToggleExpand(r.key)}
                    onPress={() => p.onOpen(r)}
                    onOpenAgent={(agentId) => p.onOpen(r, agentId)}
                    onMenu={() => p.onMenu(r)}
                    onStar={() => p.onToggleSession(r)}
                  />
                ))}
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}
