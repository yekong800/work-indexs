import { type PluginWorkspacePanelProps, useTabState, useWorkspace } from "@getpaseo/plugin/client";
import { Icon, Loading, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import {
  assign, buildRows, createZone, groupByZone, inView, itemKey, matchesQuery, type Row, setPinned, sortRows, zonesOf,
} from "../shared/logic";
import { RowActions } from "./actions";
import { useDirectory } from "./directory";
import { FollowIcon, FOLLOW_COLOR } from "./icons";
import { GroupHeader, ItemRow } from "./rows";
import { jumpToAgent, jumpToWorkspace, openOrganize, rememberNavigation } from "./runtime";
import { DeviceSpaceBanner, SpacePicker } from "./space";
import { clearUndo, makeId, useIndex, useUndo } from "./store";
import { Chip, IconButton, ListScroll, MoveDialog, NEUTRAL, UndoBar, useStyles } from "./ui";

const TabSchema = z.object({
  space: z.string().nullable(),
  view: z.enum(["zones", "active", "pinned"]),
  collapsed: z.array(z.string()),
  expanded: z.array(z.string()),
});
type TabState = z.infer<typeof TabSchema>;
const DEFAULT_TAB: TabState = { space: null, view: "zones", collapsed: [], expanded: [] };

/** The index beside the chat: switch sessions and file the current one without leaving it. */
export function IndexPanel({ theme, workspaceId, navigation, tab, host }: PluginWorkspacePanelProps) {
  const s = useStyles(theme);
  const { c } = s;
  rememberNavigation(navigation);
  const home = host.id;
  const index = useIndex(home);
  const directory = useDirectory(host);
  const [tabState, setTabState] = useTabState(tab, TabSchema, DEFAULT_TAB);
  const [query, setQuery] = useState("");
  const [moving, setMoving] = useState<string[] | null>(null);
  const [actionRow, setActionRow] = useState<Row | null>(null);
  const undo = useUndo();

  const spaceId = index.resolveSpaceId(tabState.space);
  const space = index.space(spaceId);
  const zones = zonesOf(space, "session");
  const current = useWorkspace(workspaceId, (w) => ({ title: w.title ?? w.name, project: w.projectDisplayName }));

  const rows = useMemo(() => (directory.dir ? buildRows("session", directory.dir, space, home) : []), [directory.dir, space, home]);
  const multiHost = (directory.dir?.hosts.length ?? 1) > 1;
  const currentKey = itemKey(home, workspaceId);
  const visible = rows.filter((r) => inView(r, "all", directory.now, space) && matchesQuery(r, query));
  const activeCount = rows.filter((r) => inView(r, "active", directory.now, space)).length;
  const pinnedCount = rows.filter((r) => inView(r, "pinned", directory.now, space)).length;
  const currentRow = rows.find((r) => r.key === currentKey) ?? null;
  const currentZone = zones.find((z) => z.id === currentRow?.zoneId) ?? null;
  const pinnedCurrent = currentRow?.pinned ?? space.pinned.includes(currentKey);

  // Pin the resolved space to this tab so another person's choice never moves it.
  useEffect(() => {
    if (index.status === "ready" && tabState.space !== spaceId) setTabState({ ...tabState, space: spaceId });
  }, [index.status, spaceId, tabState, setTabState]);

  // Hide the undo strip a few seconds after the edit.
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(clearUndo, Math.max(0, 8000 - (Date.now() - undo.at)));
    return () => clearTimeout(t);
  }, [undo]);

  const patchTab = (patch: Partial<TabState>) => setTabState({ ...tabState, ...patch });
  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const open = (r: (typeof rows)[number]) => jumpToWorkspace(navigation, r.id, { serverId: r.serverId, home });
  const star = (id: string, value: boolean) => void index.edit(spaceId, (sp) => setPinned(sp, [id], value), value ? "已加入我的关注" : "已取消关注");
  const nameOf = (key: string) => rows.find((r) => r.key === key)?.name ?? current?.title ?? "会话";

  const move = (ids: string[], zoneId: string | null) => {
    const label = `已将「${ids.length === 1 ? nameOf(ids[0]!) : `${ids.length} 个会话`}」移到「${zoneId ? zones.find((z) => z.id === zoneId)?.name ?? "" : "未分区"}」`;
    void index.edit(spaceId, (sp) => assign(sp, "session", ids, zoneId), label);
    setMoving(null);
  };
  const createAndMove = (ids: string[], name: string) => {
    void index.edit(spaceId, (sp) => {
      const created = createZone(sp, "session", name, () => makeId("z"));
      return assign(created.space, "session", ids, created.zone.id);
    }, `已新建区域「${name}」并移入`);
    setMoving(null);
  };

  const renderRow = (r: (typeof rows)[number]) => (
    <ItemRow
      key={r.key}
      row={r}
      c={c}
      now={directory.now}
      current={r.key === currentKey}
      compact
      showHost={multiHost}
      expanded={tabState.expanded.includes(r.key)}
      onToggleExpand={() => patchTab({ expanded: toggleIn(tabState.expanded, r.key) })}
      onPress={() => open(r)}
      onOpenAgent={(agentId) => jumpToAgent(navigation, agentId, r.id, { serverId: r.serverId, home })}
      onMenu={() => setActionRow(r)}
      onStar={() => star(r.key, !r.pinned)}
    />
  );

  let body;
  if (index.status === "loading" || (!directory.dir && !directory.error)) {
    body = <Loading />;
  } else if (directory.error && !directory.dir) {
    body = (
      <View style={{ padding: 16, gap: 8 }}>
        <Text style={s.muted}>读取会话列表失败：{directory.error}</Text>
        <Chip c={c} icon="RefreshCw" label="重试" onPress={directory.refresh} />
      </View>
    );
  } else if (tabState.view === "zones") {
    const groups = groupByZone(visible, zones);
    body = (
      <ListScroll>
        {zones.length === 0 ? (
          <Text style={[s.tiny, { paddingHorizontal: 8, paddingTop: 8 }]}>还没有区域。点任意会话右侧的「⋯」，输入名字即可新建区域并移入。</Text>
        ) : null}
        {groups.map((g) => {
          const key = g.zone?.id ?? "none";
          if (g.zone === null && zones.length === 0) return <View key={key}>{g.rows.map(renderRow)}</View>;
          const collapsed = tabState.collapsed.includes(key);
          return (
            <View key={key}>
              <GroupHeader
                c={c}
                name={g.zone?.name ?? "未分区"}
                color={g.zone?.color ?? NEUTRAL}
                count={g.rows.length}
                pinnedCount={g.rows.filter((r) => r.pinned).length}
                collapsed={collapsed}
                onToggle={() => patchTab({ collapsed: toggleIn(tabState.collapsed, key) })}
              />
              {collapsed ? null : g.rows.length ? g.rows.map(renderRow) : <Text style={[s.tiny, { paddingLeft: 30, paddingBottom: 4 }]}>空</Text>}
            </View>
          );
        })}
      </ListScroll>
    );
  } else {
    const list = sortRows(rows.filter((r) => inView(r, tabState.view === "active" ? "active" : "pinned", directory.now, space) && matchesQuery(r, query)));
    body = (
      <ListScroll>
        {list.length ? list.map(renderRow) : <Text style={[s.tiny, { padding: 12 }]}>{tabState.view === "pinned" ? "还没有关注的会话。点会话右侧的书签图标即可。" : "没有活跃的会话。"}</Text>}
      </ListScroll>
    );
  }

  return (
    <View style={s.root}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 10 }}>
        <Text style={[s.strong, { flex: 1 }]}>工作索引</Text>
        <SpacePicker index={index} spaceId={spaceId} c={c} onSelect={(id) => patchTab({ space: id })} />
        <IconButton c={c} name="LayoutGrid" label="打开整理页" onPress={() => openOrganize(spaceId)} />
      </View>

      <DeviceSpaceBanner index={index} c={c} />

      {undo && undo.spaceId === spaceId ? (
        <UndoBar c={c} label={undo.label} onUndo={() => void index.undo()} onDismiss={clearUndo} />
      ) : null}

      <View style={[s.card, { marginHorizontal: 10, marginTop: 10, padding: 10, gap: 6 }]}>
        <Text style={s.tiny}>当前会话</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text numberOfLines={1} style={[s.strong, { flex: 1 }]}>{current?.title ?? currentRow?.name ?? "—"}</Text>
          {currentRow ? <IconButton c={c} name="Pencil" size={13} label="重命名当前会话" onPress={() => setActionRow(currentRow)} /> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={pinnedCurrent ? "取消关注" : "关注"}
            onPress={() => star(currentKey, !pinnedCurrent)}
            hitSlop={6}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 99, borderWidth: 1, borderColor: pinnedCurrent ? FOLLOW_COLOR : c.border, backgroundColor: pressed ? c.surface2 : pinnedCurrent ? `${FOLLOW_COLOR}1f` : "transparent" })}
          >
            <FollowIcon on={pinnedCurrent} size={13} offColor={c.foregroundMuted} />
            <Text style={{ fontSize: 11, color: pinnedCurrent ? FOLLOW_COLOR : c.foregroundMuted, fontWeight: pinnedCurrent ? "600" : "400" }}>{pinnedCurrent ? "我的关注" : "关注"}</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="更改当前会话的区域"
          onPress={() => setMoving([currentKey])}
          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7, backgroundColor: pressed ? c.surface0 : c.surface2 })}
        >
          <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: currentZone?.color ?? NEUTRAL }} />
          <Text style={{ flex: 1, fontSize: 12, color: c.foreground }}>区域：{currentZone?.name ?? "未分区"}</Text>
          <Icon name="ChevronDown" size={13} color={c.foregroundMuted} />
        </Pressable>
        {currentRow === null && directory.dir ? <Text style={s.tiny}>这个会话不在当前空间的「我的」范围内。</Text> : null}
      </View>

      <View style={{ paddingHorizontal: 10, paddingTop: 10, gap: 8 }}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索会话"
          placeholderTextColor={c.foregroundMuted}
          style={s.input}
        />
        <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
          <Chip c={c} label={`我的关注 ${pinnedCount}`} icon="Bookmark" active={tabState.view === "pinned"} tint={pinnedCount > 0 ? FOLLOW_COLOR : undefined} onPress={() => patchTab({ view: "pinned" })} />
          <Chip c={c} label="按区域" active={tabState.view === "zones"} onPress={() => patchTab({ view: "zones" })} />
          <Chip c={c} label={`活跃 ${activeCount}`} active={tabState.view === "active"} onPress={() => patchTab({ view: "active" })} />
        </View>
      </View>

      <View style={{ flex: 1, paddingTop: 4 }}>{body}</View>

      {!navigation ? <Text style={[s.tiny, { padding: 10 }]}>当前客户端不支持从插件跳转会话，请升级 Paseo。</Text> : null}

      <MoveDialog
        c={c}
        open={moving !== null}
        zones={zones}
        count={moving?.length ?? 0}
        current={moving && moving.length === 1 ? (rows.find((r) => r.key === moving[0])?.zoneId ?? null) : undefined}
        onClose={() => setMoving(null)}
        onMove={(zoneId) => moving && move(moving, zoneId)}
        onCreateAndMove={(name) => moving && createAndMove(moving, name)}
      />
      <RowActions
        c={c}
        row={actionRow}
        home={home}
        onClose={() => setActionRow(null)}
        onMove={(r) => setMoving([r.key])}
        onToggleFollow={(r) => star(r.key, !r.pinned)}
        onRenamed={directory.refresh}
      />
    </View>
  );
}
