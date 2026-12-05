import { Icon } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { relativeTime, type Row, STATUS_LABEL } from "../shared/logic";
import type { Zone } from "../shared/model";
import { FollowCount, FollowIcon, FOLLOW_COLOR } from "./icons";
import { type Colors, IconButton, StatusDot, Swatch } from "./ui";

export interface RowProps {
  row: Row;
  c: Colors;
  now: number;
  /** Highlights the session open in this workspace tab. */
  current?: boolean;
  zone?: Zone | null;
  showZone?: boolean;
  expanded?: boolean;
  selecting?: boolean;
  selected?: boolean;
  compact?: boolean;
  /** Show which host the item lives on (when more than one host is known). */
  showHost?: boolean;
  /** Every row in the list is followed (the 我的关注 tab): skip the mark before the name. */
  hideFollowMark?: boolean;
  /** Rendered under its project folder: omit the project name from the subtitle. */
  hideProject?: boolean;
  onPress(): void;
  onMenu(): void;
  onStar(): void;
  onToggleExpand?(): void;
  onOpenAgent?(agentId: string): void;
}

/** One session (workspace) or project line. */
export function ItemRow(p: RowProps) {
  const { row, c } = p;
  const status = STATUS_LABEL[row.status];
  const canExpand = row.level === "session" && row.agents.length > 1 && !p.selecting;
  // Narrow panels keep the name line for the name; host and zone move into the subtitle.
  const inlineMeta = p.compact ? [p.showZone && p.zone ? p.zone.name : null, p.showHost ? row.hostLabel : null] : [];
  const sub = row.level === "session"
    ? [p.hideProject ? null : row.sub, ...inlineMeta, row.branch, relativeTime(row.activityAt, p.now)].filter(Boolean).join(" · ")
    : [`${row.count} 个会话`, relativeTime(row.activityAt, p.now), p.compact ? null : row.sub].filter(Boolean).join(" · ");
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={row.name}
        onPress={p.onPress}
        onLongPress={p.selecting ? undefined : p.onMenu}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
          flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 8,
          borderLeftWidth: p.current ? 2 : 0, borderLeftColor: c.accent,
          backgroundColor: p.selected ? `${c.accent}22` : p.current ? c.surface2 : pressed || hovered ? c.surface1 : "transparent",
        })}
      >
        {p.selecting ? (
          <View style={{ width: 16, height: 16, borderRadius: 4, borderWidth: 1.5, borderColor: p.selected ? c.accent : c.border, backgroundColor: p.selected ? c.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
            {p.selected ? <Icon name="Check" size={11} color={c.accentForeground} /> : null}
          </View>
        ) : null}
        {canExpand ? (
          <IconButton c={c} name={p.expanded ? "ChevronDown" : "ChevronRight"} size={13} label={p.expanded ? "收起会话" : "展开会话"} onPress={() => p.onToggleExpand?.()} />
        ) : (
          <View style={{ width: row.level === "session" ? 21 : 0, alignItems: "center" }}>
            {row.level === "session" ? <StatusDot status={row.status} c={c} /> : null}
          </View>
        )}
        {row.level === "project" ? <Icon name="Folder" size={15} color={c.foregroundMuted} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            {row.pinned && !p.hideFollowMark ? <FollowIcon on size={12} offColor={c.foregroundMuted} /> : null}
            <Text numberOfLines={1} style={{ flexShrink: 1, color: c.foreground, fontSize: 13, fontWeight: p.current || row.pinned ? "600" : "400" }}>{row.name}</Text>
            {row.level === "project" ? <FollowCount count={row.pinnedCount} /> : null}
            {canExpand ? <StatusDot status={row.status} c={c} size={6} /> : null}
          </View>
          <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: 11 }}>{sub}</Text>
        </View>
        {p.showHost && !p.compact ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, borderWidth: 1, borderColor: c.border }}>
            <Icon name="Monitor" size={10} color={c.foregroundMuted} />
            <Text numberOfLines={1} style={{ fontSize: 10, color: c.foregroundMuted, maxWidth: 80 }}>{row.hostLabel}</Text>
          </View>
        ) : null}
        {p.showZone && p.zone && !p.compact ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 1, borderRadius: 99, backgroundColor: c.surface2 }}>
            <Swatch color={p.zone.color} size={7} />
            <Text numberOfLines={1} style={{ fontSize: 11, color: c.foregroundMuted, maxWidth: 90 }}>{p.zone.name}</Text>
          </View>
        ) : null}
        {status && !p.compact ? <Text style={{ fontSize: 11, color: c.foregroundMuted }}>{status}</Text> : null}
        {canExpand ? <Text style={{ fontSize: 10, color: c.foregroundMuted, borderWidth: 1, borderColor: c.border, borderRadius: 4, paddingHorizontal: 4 }}>{row.agents.length}</Text> : null}
        {!p.selecting ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={row.pinned ? "取消关注" : "关注"}
              onPress={p.onStar}
              hitSlop={6}
              style={({ pressed }) => ({ padding: 4, borderRadius: 6, backgroundColor: pressed ? c.surface2 : row.pinned ? `${FOLLOW_COLOR}1f` : "transparent" })}
            >
              <FollowIcon on={row.pinned} size={14} offColor={c.foregroundMuted} />
            </Pressable>
            <IconButton c={c} name="Ellipsis" size={14} label="会话操作" onPress={p.onMenu} />
          </>
        ) : null}
      </Pressable>
      {canExpand && p.expanded ? (
        <View style={{ marginLeft: 26, borderLeftWidth: 1, borderLeftColor: c.border, paddingLeft: 6, marginBottom: 2 }}>
          {row.agents.map((a) => (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={a.title}
              onPress={() => p.onOpenAgent?.(a.id)}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5, paddingHorizontal: 8, borderRadius: 6, backgroundColor: pressed ? c.surface1 : "transparent" })}
            >
              <StatusDot status={a.attention ? "attention" : a.status} c={c} size={6} />
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: c.foreground }}>{a.title}</Text>
              <Text style={{ fontSize: 11, color: c.foregroundMuted }}>{relativeTime(a.activityAt, p.now)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function GroupHeader({
  c, name, color, count, collapsed, onToggle, onMenu, hint, pinnedCount = 0,
}: { c: Colors; name: string; color: string; count: number; collapsed?: boolean; onToggle?(): void; onMenu?(): void; hint?: string; pinnedCount?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name} ${count}`}
      onPress={onToggle}
      style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 6, paddingTop: 10, paddingBottom: 4 }}
    >
      {onToggle ? <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} size={12} color={c.foregroundMuted} /> : null}
      <Swatch color={color} />
      <Text style={{ fontSize: 12, color: c.foreground, fontWeight: "600" }}>{name}</Text>
      <Text style={{ fontSize: 12, color: c.foregroundMuted }}>{count}</Text>
      <FollowCount count={pinnedCount} />
      {hint ? <Text numberOfLines={1} style={{ flex: 1, fontSize: 11, color: c.foregroundMuted }}>{hint}</Text> : <View style={{ flex: 1 }} />}
      {onMenu ? <IconButton c={c} name="Ellipsis" size={13} label={`区域「${name}」菜单`} onPress={onMenu} /> : null}
    </Pressable>
  );
}
