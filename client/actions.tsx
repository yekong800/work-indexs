import { getPaseoClient, usePaseo } from "@getpaseo/plugin/client";
import { Modal, useToast } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import type { Row } from "../shared/logic";
import { type Colors, MenuItem, NameDialog } from "./ui";

/** Sets a session's (workspace's) native title on its own host; null restores the derived name. */
export function useRenameSession(home: string) {
  const selected = usePaseo();
  return async (row: Row, title: string | null) => {
    const api = row.serverId === home ? selected : getPaseoClient(row.serverId);
    await api.workspaces.ref(row.id).setTitle(title);
  };
}

/**
 * The "⋯" menu of a row: rename (sessions), restore the default name, move to a zone, follow.
 * Renaming changes the workspace's real title, so the native sidebar and other devices see it too.
 */
export function RowActions({
  c, row, home, onClose, onMove, onToggleFollow, onRenamed,
}: {
  c: Colors; row: Row | null; home: string; onClose(): void;
  onMove(row: Row): void; onToggleFollow(row: Row): void; onRenamed?(): void;
}) {
  const rename = useRenameSession(home);
  const toast = useToast();
  const [renaming, setRenaming] = useState<Row | null>(null);
  const isSession = row?.level === "session";

  const apply = async (target: Row, title: string | null) => {
    try {
      await rename(target, title);
      toast.show(title ? `已重命名为「${title}」` : "已恢复默认名称", { variant: "success" });
      onRenamed?.();
    } catch (error) {
      toast.error(`重命名失败：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <>
      <Modal title={row ? row.name : "会话"} open={row !== null} onOpenChange={(o) => !o && onClose()}>
        <Modal.Content contentContainerStyle={{ padding: 12, gap: 2 }}>
          {row && row.hostLabel && row.serverId !== home ? (
            <View style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
              <Text style={{ fontSize: 12, color: c.foregroundMuted }}>在 {row.hostLabel} 上</Text>
            </View>
          ) : null}
          {isSession ? (
            <MenuItem c={c} icon="Pencil" label="重命名" onPress={() => { const r = row; onClose(); setRenaming(r); }} />
          ) : null}
          {isSession ? (
            <MenuItem c={c} icon="RotateCcw" label="恢复默认名称" onPress={() => { const r = row!; onClose(); void apply(r, null); }} />
          ) : null}
          <MenuItem c={c} icon="FolderInput" label="移动到区域" onPress={() => { const r = row!; onClose(); onMove(r); }} />
          <MenuItem
            c={c}
            icon={row?.pinned ? "BookmarkMinus" : "BookmarkPlus"}
            label={row?.pinned ? "取消关注" : "关注"}
            onPress={() => { const r = row!; onClose(); onToggleFollow(r); }}
          />
        </Modal.Content>
      </Modal>
      <NameDialog
        c={c}
        open={renaming !== null}
        title="重命名会话"
        initial={renaming?.name ?? ""}
        placeholder="会话名称"
        maxLength={120}
        hint="改的是会话本身的名称，左侧列表和其他设备上也会显示新名称。"
        onClose={() => setRenaming(null)}
        onSubmit={(value) => {
          const target = renaming;
          setRenaming(null);
          if (target && value !== target.name) void apply(target, value);
        }}
      />
    </>
  );
}
