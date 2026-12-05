import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  assign, buildRows, createZone, deleteZone, groupByZone, inView, itemKey, matchesQuery, moveZone, unreachableCounts,
  type Row, setPinned, type SmartView, sortRows, updateZone, VIEW_LABEL, zonesOf,
} from "../shared/logic";
import type { Level, Zone } from "../shared/model";
import { PLUGIN_VERSION } from "../shared/version";
import { RowActions } from "./actions";
import { useDirectory } from "./directory";
import { FOLLOW_COLOR, FollowCount } from "./icons";
import { GroupHeader, ItemRow } from "./rows";
import { jumpToAgent, jumpToWorkspace, rememberNavigation } from "./runtime";
import { SettingsDialog } from "./settings-dialog";
import { DeviceSpaceBanner, SpacePicker } from "./space";
import { clearUndo, makeId, useIndex, useUndo } from "./store";
import { Button, Chip, type Colors, IconButton, MoveDialog, NameDialog, NEUTRAL, Swatch, UndoBar, useStyles, ZoneMenu } from "./ui";

type View_ = { kind: "smart"; id: SmartView } | { kind: "zone"; id: string } | { kind: "project"; id: string };
/** 我的关注 is rendered first on its own; these follow the "all" row. */
const SMART_ORDER: SmartView[] = ["active", "recent", "unzoned"];
const SMART_ICON: Record<SmartView, string> = { all: "List", active: "Zap", pinned: "Bookmark", recent: "Clock", unzoned: "Inbox", system: "Cpu" };

function NavRow({ c, label, count, active, onPress, icon, swatch, onMenu, tint, pinned = 0 }: { c: Colors; label: string; count?: number; active?: boolean; onPress(): void; icon?: string; swatch?: string; onMenu?(): void; tint?: string; pinned?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 7, backgroundColor: active ? c.surface2 : pressed ? c.surface1 : "transparent" })}
    >
      {swatch ? <Swatch color={swatch} size={9} /> : null}
      {icon ? <IconGlyph c={c} name={icon} active={active} tint={tint} /> : null}
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: tint ?? (active ? c.foreground : c.foregroundMuted), fontWeight: tint ? "600" : "400" }}>{label}</Text>
      <FollowCount count={pinned} />
      {count !== undefined ? <Text style={{ fontSize: 11, color: tint ?? c.foregroundMuted, fontWeight: tint ? "600" : "400" }}>{count}</Text> : null}
      {onMenu ? <IconButton c={c} name="Ellipsis" size={13} label={`${label} 菜单`} onPress={onMenu} /> : null}
    </Pressable>
  );
}
function IconGlyph({ c, name, active, tint }: { c: Colors; name: string; active?: boolean; tint?: string }) {
  return <Icon name={name} size={14} color={tint ?? (active ? c.accent : c.foregroundMuted)} />;
}

/** Full-screen organizing: zones, smart views, bulk moves, and space settings. */
export function OrganizeScreen({ theme, layout, navigation, params, host }: PluginScreenProps) {
  const s = useStyles(theme);
  const { c } = s;
  rememberNavigation(navigation);
  const home = host.id;
  const index = useIndex(home);
  const directory = useDirectory(host);
  const [hostFilter, setHostFilter] = useState<string | null>(null);
  const undo = useUndo();
  const [spacePick, setSpacePick] = useState<string | null>(params.space ?? null);
  const [level, setLevel] = useState<Level>("session");
  const [view, setView] = useState<View_>({ kind: "smart", id: "all" });
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [moving, setMoving] = useState<string[] | null>(null);
  const [actionRow, setActionRow] = useState<Row | null>(null);
  const [zoneMenu, setZoneMenu] = useState<Zone | null>(null);
  const [naming, setNaming] = useState<{ mode: "create" } | { mode: "rename"; zone: Zone } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<string[]>([]);

  const spaceId = index.resolveSpaceId(spacePick);
  const space = index.space(spaceId);
  const zones = zonesOf(space, level);
  const now = directory.now;

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(clearUndo, Math.max(0, 8000 - (Date.now() - undo.at)));
    return () => clearTimeout(t);
  }, [undo]);

  const hosts = directory.dir?.hosts ?? [];
  const multiHost = hosts.length > 1;
  const byHost = (list: Row[]) => (hostFilter ? list.filter((r) => r.serverId === hostFilter) : list);
  const allRows = useMemo(() => (directory.dir ? buildRows(level, directory.dir, space, home) : []), [directory.dir, space, level, home]);
  const rows = byHost(allRows);
  const sessionRows = useMemo(() => (directory.dir ? buildRows("session", directory.dir, space, home) : []), [directory.dir, space, home]);
  const unreachable = directory.dir ? unreachableCounts(space, directory.dir, home) : new Map<string, number>();
  const zoneById = (id: string | null) => (id ? space.zones.find((z) => z.id === id) ?? null : null);
  const count = (v: SmartView) => rows.filter((r) => inView(r, v, now, space)).length;

  const switchLevel = (l: Level) => { setLevel(l); setView({ kind: "smart", id: "all" }); setSelected([]); setSelecting(false); };
  const nameOf = (lvl: Level, key: string) => (lvl === level ? allRows : sessionRows).find((r) => r.key === key)?.name ?? "条目";
  const moveLevel: Level = view.kind === "project" ? "session" : level;

  const move = (ids: string[], zoneId: string | null) => {
    const target = zoneId ? zoneById(zoneId)?.name ?? "" : "未分区";
    const what = ids.length === 1 ? `「${nameOf(moveLevel, ids[0]!)}」` : `${ids.length} 项`;
    void index.edit(spaceId, (sp) => assign(sp, moveLevel, ids, zoneId), `已将${what}移到「${target}」`);
    setMoving(null);
    setSelected([]);
  };
  const createAndMove = (ids: string[], name: string) => {
    void index.edit(spaceId, (sp) => {
      const created = createZone(sp, moveLevel, name, () => makeId("z"));
      return assign(created.space, moveLevel, ids, created.zone.id);
    }, `已新建区域「${name}」并移入 ${ids.length} 项`);
    setMoving(null);
    setSelected([]);
  };
  const star = (ids: string[], value: boolean) => void index.edit(spaceId, (sp) => setPinned(sp, ids, value), value ? `已关注 ${ids.length} 项` : `已取消关注 ${ids.length} 项`);

  const onRowPress = (r: Row) => {
    if (selecting) {
      setSelected((cur) => (cur.includes(r.key) ? cur.filter((x) => x !== r.key) : [...cur, r.key]));
      return;
    }
    if (r.level === "project") {
      setView({ kind: "project", id: r.key });
      return;
    }
    jumpToWorkspace(navigation, r.id, { serverId: r.serverId, home });
  };

  const renderRow = (r: Row, showZone: boolean) => (
    <ItemRow
      key={r.key}
      row={r}
      c={c}
      now={now}
      compact={layout.compact}
      showHost={multiHost && !hostFilter}
      zone={zoneById(r.zoneId)}
      showZone={showZone}
      selecting={selecting}
      selected={selected.includes(r.key)}
      expanded={expanded.includes(r.key)}
      onToggleExpand={() => setExpanded((cur) => (cur.includes(r.key) ? cur.filter((x) => x !== r.key) : [...cur, r.key]))}
      onPress={() => onRowPress(r)}
      onOpenAgent={(agentId) => jumpToAgent(navigation, agentId, r.id, { serverId: r.serverId, home })}
      onMenu={() => setActionRow(r)}
      onStar={() => star([r.key], !r.pinned)}
    />
  );

  // ----- header + body for the current view -----
  let title = level === "project" ? "我的 project" : "我的会话";
  let desc = "点会话直接跳到它的对话。点「⋯」或长按移动到区域，「多选」可以批量移动。";
  let listRows: Row[] = [];
  let grouped = false;
  if (view.kind === "smart" && view.id === "all") {
    grouped = true;
    listRows = rows.filter((r) => inView(r, "all", now, space) && matchesQuery(r, query));
  } else if (view.kind === "smart") {
    title = VIEW_LABEL[view.id];
    desc = {
      active: `运行中、等待输入，或 ${space.activeHours} 小时内有动静。自动计算，不用维护。`,
      pinned: "你关注的会话和 project，跨所有主机。",
      recent: "7 天内有活动，按时间倒序。",
      unzoned: "还没归类的条目。新建的 project 和会话会先出现在这里。",
      system: "Team Work 协作、账号预检等自动生成的条目。",
      all: "",
    }[view.id];
    listRows = sortRows(rows.filter((r) => inView(r, view.id, now, space) && matchesQuery(r, query)));
  } else if (view.kind === "zone") {
    const z = zoneById(view.id);
    title = z?.name ?? "区域";
    desc = `自定义区域 · ${level === "project" ? "Project" : "会话"}`;
    listRows = sortRows(rows.filter((r) => r.zoneId === view.id && !r.system && matchesQuery(r, query)));
  } else {
    const p = directory.dir?.projects.find((x) => itemKey(x.serverId, x.id) === view.id);
    title = p?.name ?? "Project";
    desc = `${multiHost && p ? `${hosts.find((h) => h.serverId === p.serverId)?.label ?? ""} · ` : ""}${p?.rootPath ?? ""} · 关注的在前，再按最后活动排序`;
    listRows = sortRows(sessionRows.filter((r) => p && r.serverId === p.serverId && r.projectId === p.id && matchesQuery(r, query)));
  }

  const nav = (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: "row", gap: 6, paddingBottom: 6 }}>
        <Chip c={c} icon="Folder" label="Project" active={level === "project"} onPress={() => switchLevel("project")} />
        <Chip c={c} icon="MessageSquare" label="会话" active={level === "session"} onPress={() => switchLevel("session")} />
      </View>
      <NavRow c={c} icon={SMART_ICON.pinned} label={VIEW_LABEL.pinned} count={count("pinned")} tint={count("pinned") > 0 ? FOLLOW_COLOR : undefined} active={view.kind === "smart" && view.id === "pinned"} onPress={() => setView({ kind: "smart", id: "pinned" })} />
      <NavRow c={c} icon={level === "project" ? "Folder" : "MessageSquare"} label={level === "project" ? "我的 project" : "我的会话"} count={count("all")} active={view.kind === "smart" && view.id === "all"} onPress={() => setView({ kind: "smart", id: "all" })} />
      {SMART_ORDER.map((v) => (
        <NavRow key={v} c={c} icon={SMART_ICON[v]} label={VIEW_LABEL[v]} count={count(v)} tint={v === "pinned" && count(v) > 0 ? FOLLOW_COLOR : undefined} active={view.kind === "smart" && view.id === v} onPress={() => setView({ kind: "smart", id: v })} />
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 12, paddingBottom: 2 }}>
        <Text style={{ flex: 1, fontSize: 11, color: c.foregroundMuted }}>{level === "project" ? "Project 区域" : "会话区域"}</Text>
        <IconButton c={c} name="Plus" size={13} label="新建区域" onPress={() => setNaming({ mode: "create" })} />
      </View>
      {zones.map((z) => (
        <NavRow key={z.id} c={c} swatch={z.color} label={z.name} count={rows.filter((r) => r.zoneId === z.id && !r.system).length} pinned={rows.filter((r) => r.zoneId === z.id && !r.system && r.pinned).length} active={view.kind === "zone" && view.id === z.id} onPress={() => setView({ kind: "zone", id: z.id })} onMenu={() => setZoneMenu(z)} />
      ))}
      {zones.length === 0 ? <Text style={{ fontSize: 11, color: c.foregroundMuted, paddingHorizontal: 8, paddingVertical: 4 }}>还没有区域</Text> : null}
      {multiHost ? (
        <>
          <Text style={{ fontSize: 11, color: c.foregroundMuted, paddingHorizontal: 8, paddingTop: 12 }}>主机</Text>
          <NavRow c={c} icon="Monitor" label="全部主机" count={allRows.filter((r) => !r.system).length} active={hostFilter === null} onPress={() => setHostFilter(null)} />
          {hosts.map((h) => {
            const n = allRows.filter((r) => r.serverId === h.serverId && !r.system).length;
            const away = unreachable.get(h.serverId) ?? 0;
            const label = h.loaded ? h.label : `${h.label}（${h.online ? "读取失败" : "离线"}${away ? `，保留 ${away} 条` : ""}）`;
            return <NavRow key={h.serverId} c={c} icon={h.serverId === home ? "House" : "Laptop"} label={label} count={h.loaded ? n : undefined} active={hostFilter === h.serverId} onPress={() => setHostFilter(h.serverId)} />;
          })}
        </>
      ) : null}
      {!space.hideSystem ? (
        <>
          <Text style={{ fontSize: 11, color: c.foregroundMuted, paddingHorizontal: 8, paddingTop: 12 }}>系统</Text>
          <NavRow c={c} icon="Cpu" label={VIEW_LABEL.system} count={count("system")} active={view.kind === "smart" && view.id === "system"} onPress={() => setView({ kind: "smart", id: "system" })} />
        </>
      ) : null}
    </View>
  );

  let body;
  if (index.status === "loading" || (!directory.dir && !directory.error)) body = <Loading />;
  else if (!directory.dir) body = <Text style={[s.muted, { padding: 16 }]}>读取失败：{directory.error}</Text>;
  else if (grouped) {
    body = groupByZone(listRows, zones).map((g) => {
      const key = g.zone?.id ?? "none";
      const isCollapsed = collapsed.includes(key);
      return (
        <View key={key}>
          <GroupHeader
            c={c}
            name={g.zone?.name ?? "未分区"}
            color={g.zone?.color ?? NEUTRAL}
            count={g.rows.length}
            pinnedCount={g.rows.filter((r) => r.pinned).length}
            collapsed={isCollapsed}
            hint={g.zone ? undefined : "新条目默认落在这里"}
            onToggle={() => setCollapsed((cur) => (cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]))}
            onMenu={g.zone ? () => setZoneMenu(g.zone) : undefined}
          />
          {isCollapsed ? null : g.rows.length ? g.rows.map((r) => renderRow(r, false)) : <Text style={[s.tiny, { paddingLeft: 30, paddingBottom: 6 }]}>空。点条目右侧的「⋯」把它移到这里。</Text>}
        </View>
      );
    });
  } else {
    body = listRows.length ? listRows.map((r) => renderRow(r, view.kind !== "zone")) : <Text style={[s.muted, { padding: 16 }]}>这里还没有条目。</Text>;
  }

  const selectedLevel = moveLevel;
  const moveZones = zonesOf(space, selectedLevel);

  return (
    <View style={[s.root, { flexDirection: layout.compact ? "column" : "row" }]}>
      {layout.compact ? (
        <View style={{ padding: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <SpacePicker index={index} spaceId={spaceId} c={c} onSelect={setSpacePick} />
            <View style={{ flex: 1 }} />
            <IconButton c={c} name="Settings2" label="空间设置" onPress={() => setSettingsOpen(true)} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip c={c} label="Project" active={level === "project"} onPress={() => switchLevel("project")} />
            <Chip c={c} label="会话" active={level === "session"} onPress={() => switchLevel("session")} />
            <Chip c={c} icon="Bookmark" label={`${VIEW_LABEL.pinned} ${count("pinned")}`} tint={count("pinned") > 0 ? FOLLOW_COLOR : undefined} active={view.kind === "smart" && view.id === "pinned"} onPress={() => setView({ kind: "smart", id: "pinned" })} />
            <Chip c={c} label="全部" active={view.kind === "smart" && view.id === "all"} onPress={() => setView({ kind: "smart", id: "all" })} />
            {SMART_ORDER.map((v) => <Chip key={v} c={c} label={`${VIEW_LABEL[v]} ${count(v)}`} tint={v === "pinned" && count(v) > 0 ? FOLLOW_COLOR : undefined} active={view.kind === "smart" && view.id === v} onPress={() => setView({ kind: "smart", id: v })} />)}
            {zones.map((z) => <Chip key={z.id} c={c} swatch={z.color} label={z.name} active={view.kind === "zone" && view.id === z.id} onPress={() => setView({ kind: "zone", id: z.id })} />)}
            <Chip c={c} icon="Plus" label="区域" onPress={() => setNaming({ mode: "create" })} />
          </ScrollView>
        </View>
      ) : (
        <View style={{ width: 240, borderRightWidth: 1, borderRightColor: c.border, backgroundColor: c.surface0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 12 }}>
            <SpacePicker index={index} spaceId={spaceId} c={c} onSelect={setSpacePick} />
            <View style={{ flex: 1 }} />
            <IconButton c={c} name="Settings2" label="空间设置" onPress={() => setSettingsOpen(true)} />
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 16 }}>{nav}</ScrollView>
          <Text style={{ fontSize: 10, color: c.foregroundMuted, paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border }}>工作索引 v{PLUGIN_VERSION}</Text>
        </View>
      )}

      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ paddingHorizontal: 18, paddingTop: 14, paddingBottom: 10, gap: 8, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {view.kind === "project" ? <IconButton c={c} name="ArrowLeft" label="返回" onPress={() => setView({ kind: "smart", id: "all" })} /> : null}
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 18, fontWeight: "600", color: c.foreground }}>{title}</Text>
            {view.kind === "zone" && zoneById(view.id) ? <IconButton c={c} name="Ellipsis" label="区域菜单" onPress={() => setZoneMenu(zoneById(view.id))} /> : null}
            <Button c={c} icon={selecting ? "X" : "ListChecks"} label={selecting ? "完成" : "多选"} onPress={() => { setSelecting(!selecting); setSelected([]); }} />
            {view.kind !== "project" ? <Button c={c} icon="Plus" label="新建区域" primary onPress={() => setNaming({ mode: "create" })} /> : null}
          </View>
          <Text style={s.muted}>{desc}</Text>
          <TextInput value={query} onChangeText={setQuery} placeholder="搜索" placeholderTextColor={c.foregroundMuted} style={[s.input, { maxWidth: 360 }]} />
        </View>

        <DeviceSpaceBanner index={index} c={c} />
        {undo && undo.spaceId === spaceId ? <UndoBar c={c} label={undo.label} onUndo={() => void index.undo()} onDismiss={clearUndo} /> : null}

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 90 }}>{body}</ScrollView>

        {selecting ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", padding: 10, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface1 }}>
            <Text style={[s.strong, { marginRight: 4 }]}>已选 {selected.length} 项</Text>
            <Button c={c} icon="ArrowRight" label="移动到…" disabled={!selected.length} onPress={() => setMoving(selected)} />
            <Button c={c} icon="BookmarkPlus" label="关注" disabled={!selected.length} onPress={() => { star(selected, true); setSelected([]); }} />
            <Button c={c} icon="BookmarkMinus" label="取消关注" disabled={!selected.length} onPress={() => { star(selected, false); setSelected([]); }} />
            <Button c={c} icon="LogOut" label="移出区域" disabled={!selected.length} onPress={() => move(selected, null)} />
            <Button c={c} label="全选" onPress={() => setSelected(listRows.length ? listRows.map((r) => r.key) : [])} />
          </View>
        ) : null}
      </View>

      <MoveDialog
        c={c}
        open={moving !== null}
        zones={moveZones}
        count={moving?.length ?? 0}
        current={moving && moving.length === 1 ? ((selectedLevel === level ? allRows : sessionRows).find((r) => r.key === moving[0])?.zoneId ?? null) : undefined}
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
        onToggleFollow={(r) => star([r.key], !r.pinned)}
        onRenamed={directory.refresh}
      />
      <ZoneMenu
        c={c}
        open={zoneMenu !== null}
        zone={zoneMenu}
        onClose={() => setZoneMenu(null)}
        onRename={() => { if (zoneMenu) setNaming({ mode: "rename", zone: zoneMenu }); setZoneMenu(null); }}
        onColor={(color) => { if (zoneMenu) { void index.edit(spaceId, (sp) => updateZone(sp, zoneMenu.id, { color })); setZoneMenu({ ...zoneMenu, color }); } }}
        onMove={(dir) => zoneMenu && void index.edit(spaceId, (sp) => moveZone(sp, zoneMenu.id, dir))}
        onDelete={() => {
          if (!zoneMenu) return;
          const z = zoneMenu;
          void index.edit(spaceId, (sp) => deleteZone(sp, z.id), `已删除区域「${z.name}」，其中的条目回到未分区`);
          if (view.kind === "zone" && view.id === z.id) setView({ kind: "smart", id: "all" });
          setZoneMenu(null);
        }}
      />
      <NameDialog
        c={c}
        open={naming !== null}
        title={naming?.mode === "rename" ? "重命名区域" : `新建${level === "project" ? " Project " : "会话"}区域`}
        initial={naming?.mode === "rename" ? naming.zone.name : ""}
        placeholder="例如：跟进中、待验收、主力项目"
        onClose={() => setNaming(null)}
        onSubmit={(name) => {
          if (naming?.mode === "rename") void index.edit(spaceId, (sp) => updateZone(sp, naming.zone.id, { name }));
          else void index.edit(spaceId, (sp) => createZone(sp, level, name, () => makeId("z")).space);
          setNaming(null);
        }}
      />
      <SettingsDialog
        c={c}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        index={index}
        spaceId={spaceId}
        space={space}
        dir={directory.dir}
        onSpaceDeleted={() => setSpacePick(null)}
        home={home}
      />
    </View>
  );
}
