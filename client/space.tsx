import { Modal } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import { emptySpace } from "../shared/model";
import { makeId, type IndexState } from "./store";
import { Chip, type Colors, MenuItem, NameDialog } from "./ui";

/**
 * Picks whose index is shown. The daemon is shared, so each person keeps their own space; the
 * choice is remembered by the caller (panel tab state or screen params).
 */
export function SpacePicker({ index, spaceId, onSelect, c }: { index: IndexState; spaceId: string; onSelect(id: string): void; c: Colors }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const name = index.spaces.find((s) => s.id === spaceId)?.name ?? "默认";
  return (
    <>
      <Chip c={c} icon="User" label={name} trailing="ChevronDown" onPress={() => setOpen(true)} />
      <Modal title="个人空间" open={open} onOpenChange={setOpen}>
        <Modal.Content contentContainerStyle={{ padding: 12, gap: 2 }}>
          <View style={{ paddingHorizontal: 10, paddingBottom: 8 }}>
            <Text style={{ fontSize: 12, color: c.foregroundMuted }}>每个空间有自己的区域、关注和「我的」范围，互不影响。{index.deviceBound || index.needsDeviceChoice ? "这里的选择只对这台电脑生效，其他电脑各自记住自己的空间。" : "这台设备无法单独记住空间，选择会影响同一主机上未单独选择的设备。"}</Text>
          </View>
          {index.spaces.map((s) => (
            <MenuItem key={s.id} c={c} icon="User" label={s.name} selected={s.id === spaceId} hint={s.id === spaceId ? "当前" : undefined} onPress={() => { onSelect(s.id); index.rememberSpace(s.id); setOpen(false); }} />
          ))}
          <MenuItem c={c} icon="Plus" label="新建空间" onPress={() => setCreating(true)} />
        </Modal.Content>
      </Modal>
      <NameDialog
        c={c}
        open={creating}
        title="新建个人空间"
        initial=""
        placeholder="例如你的名字"
        onClose={() => setCreating(false)}
        onSubmit={(value) => {
          const id = makeId("s");
          void index.editDoc((d) => ({ ...d, spaces: { ...d.spaces, [id]: emptySpace(value) } })).then((ok) => {
            if (!ok) return;
            onSelect(id);
            index.rememberSpace(id);
          });
          setCreating(false);
          setOpen(false);
        }}
      />
    </>
  );
}

/**
 * Shown once per computer: every computer keeps its own space, so a new one picks an existing
 * space or creates its own before its follows and zones diverge from the others.
 */
export function DeviceSpaceBanner({ index, c }: { index: IndexState; c: Colors }) {
  const [creating, setCreating] = useState(false);
  if (!index.needsDeviceChoice) return null;
  return (
    <View style={{ marginHorizontal: 10, marginTop: 8, padding: 10, gap: 8, borderRadius: 10, borderWidth: 1, borderColor: c.accent, backgroundColor: `${c.accent}14` }}>
      <Text style={{ fontSize: 13, fontWeight: "600", color: c.foreground }}>这台电脑用哪个空间？</Text>
      <Text style={{ fontSize: 12, color: c.foregroundMuted }}>每台电脑记住自己的空间，关注和区域互不同步。可以新建一个只给这台电脑用，也可以沿用已有的。</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Chip c={c} icon="Plus" label="新建这台电脑的空间" active onPress={() => setCreating(true)} />
        {index.spaces.map((s) => (
          <Chip key={s.id} c={c} icon="User" label={`沿用「${s.name}」`} onPress={() => index.rememberSpace(s.id)} />
        ))}
      </View>
      <NameDialog
        c={c}
        open={creating}
        title="新建这台电脑的空间"
        initial="这台电脑"
        placeholder="例如：公司 iMac、家里 MacBook"
        onClose={() => setCreating(false)}
        onSubmit={(value) => {
          const id = makeId("s");
          void index.editDoc((d) => ({ ...d, spaces: { ...d.spaces, [id]: emptySpace(value) } })).then((ok) => ok && index.rememberSpace(id));
          setCreating(false);
        }}
      />
    </View>
  );
}
