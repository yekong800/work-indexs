import { Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { dropIds, type Directory, scopesFor, setScopes, staleIds, suggestScopes, unreachableCounts } from "../shared/logic";
import type { Space } from "../shared/model";
import { PLUGIN_VERSION } from "../shared/version";
import type { IndexState } from "./store";
import { Button, Chip, type Colors, IconButton, NameDialog } from "./ui";

/** Space settings: "mine" path prefixes, system rows, active window, cleanup, rename / delete. */
export function SettingsDialog({
  open, onClose, index, spaceId, space, dir, c, onSpaceDeleted, home,
}: {
  open: boolean; onClose(): void; index: IndexState; spaceId: string; space: Space; dir: Directory | null; c: Colors;
  onSpaceDeleted(): void; home: string;
}) {
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState(false);
  const hosts = dir?.hosts ?? [{ serverId: home, label: "本机", online: true, loaded: true, error: null }];
  const [hostId, setHostId] = useState(home);
  const scopes = scopesFor(space, hostId, home);
  useEffect(() => {
    if (open) setDraft("");
  }, [open]);
  const edit = (fn: (s: Space) => Space) => void index.edit(spaceId, fn);
  const addScope = (p: string) => edit((s) => setScopes(s, hostId, [...scopesFor(s, hostId, home), p]));
  const suggestions = dir ? suggestScopes(dir, hostId).filter((p) => !scopes.includes(p)) : [];
  const stale = dir ? staleIds(space, dir, home) : [];
  const unreachable = dir ? unreachableCounts(space, dir, home) : new Map<string, number>();
  const unreachableTotal = [...unreachable.values()].reduce((a, b) => a + b, 0);
  const muted = { fontSize: 12, color: c.foregroundMuted } as const;
  const h = { fontSize: 13, fontWeight: "600", color: c.foreground, marginTop: 14 } as const;

  return (
    <>
      <Modal title={`空间设置 · ${space.name}`} open={open} onOpenChange={(o) => !o && onClose()}>
        <Modal.Content contentContainerStyle={{ padding: 16, gap: 8 }}>
          <Text style={h}>「我的」范围</Text>
          <Text style={muted}>每台主机分别设置。只有路径在这些前缀下的 project 和会话才会出现在索引里，留空表示这台主机上的全部。多人共用的主机建议只填自己的目录。</Text>
          {hosts.length > 1 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {hosts.map((h) => (
                <Chip key={h.serverId} c={c} icon="Monitor" label={`${h.label}${h.online ? "" : "（离线）"} · ${scopesFor(space, h.serverId, home).length ? `${scopesFor(space, h.serverId, home).length} 条` : "全部"}`} active={h.serverId === hostId} onPress={() => setHostId(h.serverId)} />
              ))}
            </View>
          ) : null}
          {scopes.map((p) => (
            <View key={p} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: c.foreground }}>{p}</Text>
              <IconButton c={c} name="X" label={`移除 ${p}`} size={13} onPress={() => edit((s) => setScopes(s, hostId, scopesFor(s, hostId, home).filter((x) => x !== p)))} />
            </View>
          ))}
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="/Users/你的用户名/workspace/你的目录"
              placeholderTextColor={c.foregroundMuted}
              autoCapitalize="none"
              autoCorrect={false}
              onSubmitEditing={() => { if (draft.trim().startsWith("/")) { addScope(draft.trim()); setDraft(""); } }}
              style={{ flex: 1, color: c.foreground, backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 6, fontSize: 12 }}
            />
            <Button c={c} label="添加" icon="Plus" disabled={!draft.trim().startsWith("/")} onPress={() => { addScope(draft.trim()); setDraft(""); }} />
          </View>
          {suggestions.length ? (
            <View style={{ gap: 6 }}>
              <Text style={muted}>从已有 project 中选择：</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {suggestions.slice(0, 24).map((p) => <Chip key={p} c={c} icon="Plus" label={p.replace(/^\/Users\/[^/]+/, "~")} onPress={() => addScope(p)} />)}
              </View>
            </View>
          ) : null}

          <Text style={h}>显示</Text>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <Chip c={c} label={space.hideSystem ? "系统 / 协作会话：已隐藏" : "系统 / 协作会话：显示在整理页"} active={!space.hideSystem} onPress={() => edit((s) => ({ ...s, hideSystem: !s.hideSystem }))} />
          </View>
          <Text style={muted}>Team Work 协作、账号预检等自动生成的会话，路径在 ~/.paseo 下。它们永远不进入普通视图。</Text>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <Text style={muted}>「当前活跃」时间窗</Text>
            {[6, 24, 72].map((hours) => (
              <Chip key={hours} c={c} label={`${hours} 小时`} active={space.activeHours === hours} onPress={() => edit((s) => ({ ...s, activeHours: hours }))} />
            ))}
          </View>

          <Text style={h}>维护</Text>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Text style={[muted, { flex: 1 }]}>{stale.length ? `有 ${stale.length} 条区域或关注记录指向已删除或已归档的项目或会话。` : "没有失效记录。"}{unreachableTotal ? ` 另有 ${unreachableTotal} 条在离线主机上，已保留，不会被清理。` : ""}</Text>
            <Button c={c} label="清理" icon="Eraser" disabled={!stale.length} onPress={() => void index.edit(spaceId, (s) => dropIds(s, stale), `已清理 ${stale.length} 条失效记录`)} />
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
            <Button c={c} label="重命名空间" icon="Pencil" onPress={() => setRenaming(true)} />
            {index.spaces.length > 1 ? (
              <Button
                c={c}
                danger
                label="删除这个空间"
                icon="Trash2"
                onPress={() => {
                  void index.editDoc((d) => {
                    const spaces = { ...d.spaces };
                    delete spaces[spaceId];
                    return { ...d, spaces, lastSpace: d.lastSpace === spaceId ? null : d.lastSpace };
                  }).then((ok) => ok && onSpaceDeleted());
                  onClose();
                }}
              />
            ) : null}
          </View>
          <Text style={muted}>数据只记录 project 和会话的 ID 与区域的对应关系，不会移动任何真实文件夹。当前版本 v{PLUGIN_VERSION}。</Text>
        </Modal.Content>
      </Modal>
      <NameDialog c={c} open={renaming} title="重命名空间" initial={space.name} onClose={() => setRenaming(false)} onSubmit={(name) => { edit((s) => ({ ...s, name: name.slice(0, 24) })); setRenaming(false); }} />
    </>
  );
}
