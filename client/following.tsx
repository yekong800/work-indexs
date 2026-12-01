import type { PluginTheme } from "@getpaseo/plugin";
import { type PluginScreenProps, type PluginWorkspacePanelProps, useTabState } from "@getpaseo/plugin/client";
import { Loading } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { z } from "zod";
import { assign, buildRows, createZone, followingRows, itemKey, type Row, setPinned, zonesOf } from "../shared/logic";
import { useDirectory } from "./directory";
import { FOLLOW_COLOR, FollowIcon } from "./icons";
import { ItemRow } from "./rows";
import { jumpToAgent, jumpToWorkspace, openOrganize } from "./runtime";
import { DeviceSpaceBanner, SpacePicker } from "./space";
import { clearUndo, makeId, useIndex, useUndo } from "./store";
import { IconButton, ListScroll, MoveDialog, UndoBar, useStyles } from "./ui";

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
            onMenu={() => setMoving(r)}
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
