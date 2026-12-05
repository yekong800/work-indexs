import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginButtonContentProps, type PluginButtonIconProps, type PluginScreenProps, type PluginWorkspacePanelProps,
  useTabState, useWorkspace,
} from "@getpaseo/plugin/client";
import { Loading, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { z } from "zod";
import { assign, buildRows, createZone, followingRows, itemKey, type Row, setPinned, zonesOf } from "../shared/logic";
import { RowActions } from "./actions";
import { useDirectory } from "./directory";
import { FOLLOW_COLOR, FollowIcon } from "./icons";
import { ItemRow } from "./rows";
import { jumpFromPopover, jumpToAgent, jumpToWorkspace, openFollowingPanel, openOrganize, rememberNavigation, setHeaderCount } from "./runtime";
import { DeviceSpaceBanner, SpacePicker } from "./space";
import { clearUndo, makeId, useIndex, useUndo } from "./store";
import { Button, Chip, IconButton, ListScroll, MoveDialog, UndoBar, useStyles } from "./ui";

type Navigation = PluginScreenProps["navigation"];
type Host = { id: string; label: string };

/** Followed sessions of one space, kept live. */
function useFollowing(host: Host, preferredSpace: string | null) {
  const index = useIndex(host.id);
  const directory = useDirectory(host);
  const spaceId = index.resolveSpaceId(preferredSpace);
  const space = index.space(spaceId);
  const rows = useMemo(
    () => (directory.dir ? followingRows(buildRows("session", directory.dir, space, host.id)) : []),
    [directory.dir, space, host.id],
  );
  const live = rows.filter((r) => r.status === "running" || r.status === "needs_input" || r.status === "attention").length;
  return { index, directory, spaceId, space, rows, live };
}

function FollowingBody({
  theme, host, navigation, preferredSpace, onSpace, currentKey, panelId, compact,
}: {
  theme: PluginTheme; host: Host; navigation: Navigation; preferredSpace: string | null; onSpace(id: string): void;
  currentKey?: string; panelId: string; compact: boolean;
}) {
  const s = useStyles(theme);
  const { c } = s;
  const f = useFollowing(host, preferredSpace);
  const undo = useUndo();
  const [expanded, setExpanded] = useState<string[]>([]);
  const [moving, setMoving] = useState<Row | null>(null);
  const [actionRow, setActionRow] = useState<Row | null>(null);
  const zones = zonesOf(f.space, "session");
  const multiHost = (f.directory.dir?.hosts.length ?? 1) > 1;

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(clearUndo, Math.max(0, 8000 - (Date.now() - undo.at)));
    return () => clearTimeout(t);
  }, [undo]);

  const unfollow = (r: Row) => void f.index.edit(f.spaceId, (sp) => setPinned(sp, [r.key], false), `已取消关注「${r.name}」`);
  const target = (r: Row) => ({ serverId: r.serverId, home: host.id });

  let body;
  if (f.index.status === "loading" || (!f.directory.dir && !f.directory.error)) body = <Loading />;
  else if (!f.directory.dir) body = <Text style={[s.muted, { padding: 16 }]}>读取会话失败：{f.directory.error}</Text>;
  else if (f.rows.length === 0) {
    body = (
      <View style={{ padding: 18, gap: 8, alignItems: "flex-start" }}>
        <FollowIcon on={false} size={22} offColor={c.foregroundMuted} />
        <Text style={s.strong}>还没有关注的会话</Text>
        <Text style={s.muted}>在「工作索引」面板、整理页或当前会话卡上点书签图标，会话就会出现在这里。</Text>
      </View>
    );
  } else {
    body = (
      <ListScroll>
        {f.rows.map((r) => (
          <ItemRow
            key={r.key}
            row={r}
            c={c}
            now={f.directory.now}
            current={r.key === currentKey}
            compact={compact}
            showHost={multiHost}
            showZone
            hideFollowMark
            zone={f.space.zones.find((z) => z.id === r.zoneId) ?? null}
            expanded={expanded.includes(r.key)}
            onToggleExpand={() => setExpanded((cur) => (cur.includes(r.key) ? cur.filter((x) => x !== r.key) : [...cur, r.key]))}
            onPress={() => jumpToWorkspace(navigation, r.id, target(r), panelId)}
            onOpenAgent={(agentId) => jumpToAgent(navigation, agentId, r.id, target(r), panelId)}
            onMenu={() => setActionRow(r)}
            onStar={() => unfollow(r)}
          />
        ))}
      </ListScroll>
    );
  }

  return (
    <View style={s.root}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 }}>
        <FollowIcon on size={15} offColor={FOLLOW_COLOR} />
        <Text style={s.strong}>我的关注</Text>
        <Text style={[s.muted, { color: f.rows.length ? FOLLOW_COLOR : c.foregroundMuted, fontWeight: "600" }]}>{f.rows.length}</Text>
        {f.live ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.statusSuccess }} />
            <Text style={s.tiny}>{f.live} 个进行中</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <SpacePicker index={f.index} spaceId={f.spaceId} c={c} onSelect={onSpace} />
        <IconButton c={c} name="LayoutGrid" label="打开整理页" onPress={() => openOrganize(f.spaceId)} />
      </View>
      <DeviceSpaceBanner index={f.index} c={c} />
      {undo && undo.spaceId === f.spaceId ? <UndoBar c={c} label={undo.label} onUndo={() => void f.index.undo()} onDismiss={clearUndo} /> : null}
      <View style={{ flex: 1, paddingTop: 2 }}>{body}</View>
      <RowActions
        c={c}
        row={actionRow}
        home={host.id}
        onClose={() => setActionRow(null)}
        onMove={(r) => setMoving(r)}
        onToggleFollow={(r) => (r.pinned ? unfollow(r) : void f.index.edit(f.spaceId, (sp) => setPinned(sp, [r.key], true), `已关注「${r.name}」`))}
        onRenamed={f.directory.refresh}
      />
      <MoveDialog
        c={c}
        open={moving !== null}
        zones={zones}
        count={1}
        current={moving?.zoneId ?? null}
        onClose={() => setMoving(null)}
        onMove={(zoneId) => {
          if (moving) void f.index.edit(f.spaceId, (sp) => assign(sp, "session", [moving.key], zoneId), `已将「${moving.name}」移到「${zoneId ? zones.find((z) => z.id === zoneId)?.name ?? "" : "未分区"}」`);
          setMoving(null);
        }}
        onCreateAndMove={(name) => {
          if (moving) void f.index.edit(f.spaceId, (sp) => {
            const created = createZone(sp, "session", name, () => makeId("z"));
            return assign(created.space, "session", [moving.key], created.zone.id);
          }, `已新建区域「${name}」并移入`);
          setMoving(null);
        }}
      />
    </View>
  );
}

const TabSchema = z.object({ space: z.string().nullable() });

/** Explorer tab beside the chat. */
export function FollowingPanel({ theme, host, navigation, tab, workspaceId }: PluginWorkspacePanelProps) {
  rememberNavigation(navigation);
  const [state, setState] = useTabState(tab, TabSchema, { space: null });
  const index = useIndex(host.id);
  const resolved = index.resolveSpaceId(state.space);
  useEffect(() => {
    if (index.status === "ready" && state.space !== resolved) setState({ space: resolved });
  }, [index.status, resolved, state.space, setState]);
  return (
    <FollowingBody
      theme={theme}
      host={host}
      navigation={navigation}
      preferredSpace={resolved}
      onSpace={(id) => setState({ space: id })}
      currentKey={itemKey(host.id, workspaceId)}
      panelId="following"
      compact
    />
  );
}

/** Header button icon: bookmark with a status dot, sized to the slot. The count goes into the label. */
export function FollowingHeaderIcon({ theme, host, size, color, ...ctx }: PluginButtonIconProps) {
  const f = useFollowing({ id: host.id, label: host.label }, null);
  const c = theme.colors;
  const workspaceId = (ctx as { workspaceId?: string }).workspaceId;
  const count = f.rows.length;
  useEffect(() => {
    if (workspaceId) setHeaderCount(workspaceId, count);
  }, [workspaceId, count]);
  const running = f.rows.some((r) => r.status === "running");
  const waiting = f.rows.some((r) => r.status === "needs_input" || r.status === "attention");
  const dot = running ? c.statusSuccess : waiting ? c.statusWarning : null;
  const d = Math.max(6, Math.round(size * 0.42));
  return (
    <View style={{ width: size, height: size }}>
      <FollowIcon on={count > 0} size={size} offColor={color} />
      {dot ? <View style={{ position: "absolute", right: -1, top: -1, width: d, height: d, borderRadius: d / 2, backgroundColor: dot, borderWidth: 1.5, borderColor: c.surface0 }} /> : null}
    </View>
  );
}

const LIVE = new Set(["running", "needs_input", "attention"]);

/** Header popover: quick switch between followed sessions without opening the Explorer. */
export function FollowingPopover({ theme, host, workspaceId, close }: PluginButtonContentProps) {
  const s = useStyles(theme);
  const { c } = s;
  const f = useFollowing({ id: host.id, label: host.label }, null);
  const undo = useUndo();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "live" | "here">("all");
  const [expanded, setExpanded] = useState<string[]>([]);
  // Only offer undo for edits made in this popover, not ones left over from other surfaces.
  const [openedAt] = useState(() => Date.now());
  const projectId = useWorkspace(workspaceId, (w) => w.projectId);
  const currentKey = itemKey(host.id, workspaceId);
  const multiHost = (f.directory.dir?.hosts.length ?? 1) > 1;

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(clearUndo, Math.max(0, 8000 - (Date.now() - undo.at)));
    return () => clearTimeout(t);
  }, [undo]);

  const q = query.trim().toLowerCase();
  const rows = f.rows.filter((r) => {
    if (filter === "live" && !LIVE.has(r.status)) return false;
    if (filter === "here" && !(r.serverId === host.id && projectId && r.projectId === projectId)) return false;
    if (!q) return true;
    const zone = f.space.zones.find((z) => z.id === r.zoneId)?.name ?? "";
    return `${r.name} ${r.sub} ${zone} ${r.hostLabel} ${r.agents.map((a) => a.title).join(" ")}`.toLowerCase().includes(q);
  });
  const live = rows.filter((r) => LIVE.has(r.status));
  const rest = rows.filter((r) => !LIVE.has(r.status));
  const target = (r: Row) => ({ serverId: r.serverId, home: host.id });
  const go = (r: Row, agentId?: string) => {
    close();
    jumpFromPopover(r.id, target(r), agentId);
  };
  const unfollow = (r: Row) => void f.index.edit(f.spaceId, (sp) => setPinned(sp, [r.key], false), `已取消关注「${r.name}」`);

  const renderRow = (r: Row) => (
    <ItemRow
      key={r.key}
      row={r}
      c={c}
      now={f.directory.now}
      current={r.key === currentKey}
      compact
      hideFollowMark
      showHost={multiHost}
      showZone
      zone={f.space.zones.find((z) => z.id === r.zoneId) ?? null}
      expanded={expanded.includes(r.key)}
      onToggleExpand={() => setExpanded((x) => (x.includes(r.key) ? x.filter((id) => id !== r.key) : [...x, r.key]))}
      onPress={() => go(r)}
      onOpenAgent={(agentId) => go(r, agentId)}
      onMenu={() => { close(); openOrganize(f.spaceId); }}
      onStar={() => unfollow(r)}
    />
  );
  const section = (label: string, n: number) => (
    <Text style={{ fontSize: 11, color: c.foregroundMuted, paddingHorizontal: 8, paddingTop: 8, paddingBottom: 2 }}>{label} {n}</Text>
  );

  let body;
  if (f.index.status === "loading" || (!f.directory.dir && !f.directory.error)) body = <View style={{ padding: 20 }}><Loading /></View>;
  else if (!f.directory.dir) body = <Text style={[s.muted, { padding: 16 }]}>读取会话失败：{f.directory.error}</Text>;
  else if (f.rows.length === 0) {
    body = (
      <View style={{ padding: 20, gap: 8 }}>
        <FollowIcon on={false} size={22} offColor={c.foregroundMuted} />
        <Text style={s.strong}>还没有关注的会话</Text>
        <Text style={s.muted}>在「工作索引」面板、整理页或当前会话卡上点书签图标，会话就会出现在这里。</Text>
      </View>
    );
  } else if (rows.length === 0) {
    body = <Text style={[s.muted, { padding: 18 }]}>没有匹配的会话。</Text>;
  } else {
    body = (
      <>
        {live.length ? section("进行中", live.length) : null}
        {live.map(renderRow)}
        {rest.length ? section(live.length ? "其他" : "全部", rest.length) : null}
        {rest.map(renderRow)}
      </>
    );
  }

  return (
    <View style={{ width: 380, maxWidth: "100%", backgroundColor: c.surface0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8 }}>
        <FollowIcon on size={15} offColor={FOLLOW_COLOR} />
        <Text style={{ color: c.foreground, fontSize: 14, fontWeight: "600" }}>我的关注</Text>
        <Text style={{ color: f.rows.length ? FOLLOW_COLOR : c.foregroundMuted, fontSize: 13, fontWeight: "700" }}>{f.rows.length}</Text>
        {f.live ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c.statusSuccess }} />
            <Text style={s.tiny}>{f.live} 个进行中</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <SpacePicker index={f.index} spaceId={f.spaceId} c={c} onSelect={(id) => f.index.rememberSpace(id)} />
      </View>
      <DeviceSpaceBanner index={f.index} c={c} />
      <View style={{ paddingHorizontal: 12, gap: 8 }}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="在关注里搜索"
          placeholderTextColor={c.foregroundMuted}
          autoFocus
          style={s.input}
        />
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Chip c={c} label="全部" active={filter === "all"} onPress={() => setFilter("all")} />
          <Chip c={c} label="进行中" active={filter === "live"} onPress={() => setFilter("live")} />
          <Chip c={c} label="本项目" active={filter === "here"} onPress={() => setFilter("here")} />
        </View>
      </View>
      <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ paddingHorizontal: 6, paddingVertical: 4 }} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
      {undo && undo.spaceId === f.spaceId && undo.at >= openedAt ? <UndoBar c={c} label={undo.label} onUndo={() => void f.index.undo()} onDismiss={clearUndo} /> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, paddingVertical: 9, marginTop: 6, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface1 }}>
        <Button c={c} icon="PanelRight" label="固定到右侧" onPress={() => { close(); openFollowingPanel(workspaceId); }} />
        <Button c={c} icon="LayoutGrid" label="整理页" onPress={() => { close(); openOrganize(f.spaceId); }} />
      </View>
    </View>
  );
}
