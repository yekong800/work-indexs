import type { PluginTheme } from "@getpaseo/plugin";
import { Icon, Modal, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { SessionStatus } from "../shared/logic";
import { ZONE_COLORS, type Zone } from "../shared/model";

export type Colors = PluginTheme["colors"];
export const NEUTRAL = "#6b6b74";

export function useStyles(theme: PluginTheme) {
  return useMemo(() => {
    const c = theme.colors;
    return {
      c,
      root: { flex: 1, backgroundColor: c.surface0 } as const,
      text: { color: c.foreground, fontSize: 13 } as const,
      strong: { color: c.foreground, fontSize: 13, fontWeight: "600" } as const,
      muted: { color: c.foregroundMuted, fontSize: 12 } as const,
      tiny: { color: c.foregroundMuted, fontSize: 11 } as const,
      card: { backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 10 } as const,
      input: {
        color: c.foreground, backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1,
        borderRadius: 7, paddingHorizontal: 9, paddingVertical: 6, fontSize: 13,
      } as const,
      row: { flexDirection: "row", alignItems: "center" } as const,
    };
  }, [theme]);
}

export function statusColor(status: SessionStatus | string, c: Colors): string | null {
  if (status === "running") return c.statusSuccess;
  if (status === "needs_input" || status === "attention") return c.statusWarning;
  if (status === "failed" || status === "error") return c.statusDanger;
  return null;
}

export function StatusDot({ status, c, size = 7 }: { status: SessionStatus | string; c: Colors; size?: number }) {
  const color = statusColor(status, c);
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2,
        backgroundColor: color ?? "transparent", borderWidth: color ? 0 : 1.5, borderColor: c.border,
      }}
    />
  );
}

export function Swatch({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: 2, backgroundColor: color }} />;
}

export function Chip({
  label, onPress, active, c, swatch, icon, trailing, tint,
}: { label: string; onPress?: () => void; active?: boolean; c: Colors; swatch?: string; icon?: string; trailing?: string; tint?: string }) {
  const border = active ? tint ?? c.accent : tint ? `${tint}88` : c.border;
  const fg = tint ?? (active ? c.foreground : c.foregroundMuted);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99,
        borderWidth: 1, borderColor: border,
        backgroundColor: active ? `${tint ?? c.accent}26` : pressed ? c.surface2 : "transparent",
      })}
    >
      {swatch ? <Swatch color={swatch} /> : null}
      {icon ? <Icon name={icon} size={12} color={active ? c.foreground : c.foregroundMuted} /> : null}
      <Text style={{ fontSize: 12, color: fg, fontWeight: tint ? "600" : "400" }}>{label}</Text>
      {trailing ? <Icon name={trailing} size={12} color={c.foregroundMuted} /> : null}
    </Pressable>
  );
}

export function IconButton({ name, onPress, c, color, label, size = 15 }: { name: string; onPress(): void; c: Colors; color?: string; label: string; size?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ padding: 4, borderRadius: 6, backgroundColor: pressed ? c.surface2 : "transparent" })}
    >
      <Icon name={name} size={size} color={color ?? c.foregroundMuted} />
    </Pressable>
  );
}

export function Button({
  label, onPress, c, primary, danger, icon, disabled,
}: { label: string; onPress(): void; c: Colors; primary?: boolean; danger?: boolean; icon?: string; disabled?: boolean }) {
  const fg = primary ? c.accentForeground : danger ? c.statusDanger : c.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7,
        borderWidth: 1, borderColor: primary ? c.accent : c.border,
        backgroundColor: primary ? c.accent : pressed ? c.surface2 : c.surface1, opacity: disabled ? 0.5 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={13} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 12, fontWeight: primary ? "600" : "400" }}>{label}</Text>
    </Pressable>
  );
}

export function MenuItem({
  label, onPress, c, swatch, icon, hint, danger, selected,
}: { label: string; onPress(): void; c: Colors; swatch?: string; icon?: string; hint?: string; danger?: boolean; selected?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 8,
        backgroundColor: pressed || selected ? c.surface2 : "transparent",
      })}
    >
      {swatch ? <Swatch color={swatch} size={10} /> : null}
      {icon ? <Icon name={icon} size={15} color={danger ? c.statusDanger : c.foregroundMuted} /> : null}
      <Text style={{ flex: 1, fontSize: 13, color: danger ? c.statusDanger : c.foreground }}>{label}</Text>
      {hint ? <Text style={{ fontSize: 11, color: c.foregroundMuted }}>{hint}</Text> : null}
    </Pressable>
  );
}

export function Section({ title, c, children, trailing }: { title: string; c: Colors; children: ReactNode; trailing?: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 4, paddingTop: 8 }}>
        <Text style={{ flex: 1, fontSize: 11, color: c.foregroundMuted }}>{title}</Text>
        {trailing}
      </View>
      {children}
    </View>
  );
}

/** "Move to…" dialog: zones of one level, "unzoned", and create-and-move. */
export function MoveDialog({
  open, onClose, zones, current, count, onMove, onCreateAndMove, c,
}: {
  open: boolean; onClose(): void; zones: Zone[]; current: string | null | undefined; count: number;
  onMove(zoneId: string | null): void; onCreateAndMove(name: string): void; c: Colors;
}) {
  const [name, setName] = useState("");
  useEffect(() => {
    if (open) setName("");
  }, [open]);
  return (
    <Modal title={count > 1 ? `移动 ${count} 项到区域` : "移动到区域"} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 2 }}>
        {zones.map((z) => (
          <MenuItem key={z.id} c={c} label={z.name} swatch={z.color} hint={z.id === current ? "当前" : undefined} selected={z.id === current} onPress={() => onMove(z.id)} />
        ))}
        <MenuItem c={c} label="未分区" swatch={NEUTRAL} hint={current === null ? "当前" : undefined} onPress={() => onMove(null)} />
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center", marginTop: 10 }}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="新区域名称"
            placeholderTextColor={c.foregroundMuted}
            onSubmitEditing={() => name.trim() && onCreateAndMove(name.trim())}
            style={{ flex: 1, color: c.foreground, backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 6, fontSize: 13 }}
          />
          <Button c={c} label="新建并移入" icon="Plus" disabled={!name.trim()} onPress={() => onCreateAndMove(name.trim())} />
        </View>
      </Modal.Content>
    </Modal>
  );
}

/** Single-field naming dialog for zones and spaces. */
export function NameDialog({
  open, title, initial, onClose, onSubmit, c, placeholder, maxLength = 40, hint,
}: { open: boolean; title: string; initial: string; onClose(): void; onSubmit(value: string): void; c: Colors; placeholder?: string; maxLength?: number; hint?: string }) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    if (open) setValue(initial);
  }, [open, initial]);
  const submit = () => value.trim() && onSubmit(value.trim());
  return (
    <Modal title={title} open={open} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 16, gap: 12 }}>
        <TextInput
          value={value}
          onChangeText={setValue}
          autoFocus
          placeholder={placeholder}
          placeholderTextColor={c.foregroundMuted}
          onSubmitEditing={submit}
          maxLength={maxLength}
          style={{ color: c.foreground, backgroundColor: c.surface1, borderColor: c.border, borderWidth: 1, borderRadius: 7, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 }}
        />
        {hint ? <Text style={{ fontSize: 12, color: c.foregroundMuted }}>{hint}</Text> : null}
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button c={c} label="取消" onPress={onClose} />
          <Button c={c} label="确定" primary disabled={!value.trim()} onPress={submit} />
        </View>
      </Modal.Content>
    </Modal>
  );
}

/** Zone menu: rename, color, reorder, delete. */
export function ZoneMenu({
  open, zone, onClose, onRename, onColor, onMove, onDelete, c,
}: {
  open: boolean; zone: Zone | null; onClose(): void; onRename(): void; onColor(color: string): void;
  onMove(dir: -1 | 1): void; onDelete(): void; c: Colors;
}) {
  return (
    <Modal title={zone ? `区域「${zone.name}」` : "区域"} open={open && zone !== null} onOpenChange={(o) => !o && onClose()}>
      <Modal.Content contentContainerStyle={{ padding: 12, gap: 2 }}>
        <MenuItem c={c} icon="Pencil" label="重命名" onPress={onRename} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 10, paddingVertical: 8 }}>
          {ZONE_COLORS.map((color) => (
            <Pressable
              key={color}
              accessibilityRole="button"
              accessibilityLabel={`颜色 ${color}`}
              onPress={() => onColor(color)}
              style={{ width: 22, height: 22, borderRadius: 6, backgroundColor: color, borderWidth: zone?.color === color ? 2 : 0, borderColor: c.foreground }}
            />
          ))}
        </View>
        <MenuItem c={c} icon="ArrowUp" label="上移" onPress={() => onMove(-1)} />
        <MenuItem c={c} icon="ArrowDown" label="下移" onPress={() => onMove(1)} />
        <MenuItem c={c} icon="Trash2" label="删除区域（条目回到未分区）" danger onPress={onDelete} />
      </Modal.Content>
    </Modal>
  );
}

/** One-step undo strip shown after an edit. */
export function UndoBar({ label, onUndo, onDismiss, c }: { label: string; onUndo(): void; onDismiss(): void; c: Colors }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 10, marginTop: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9, backgroundColor: c.surface2, borderWidth: 1, borderColor: c.border }}>
      <Text style={{ flex: 1, fontSize: 12, color: c.foreground }} numberOfLines={1}>{label}</Text>
      <Pressable accessibilityRole="button" onPress={onUndo} hitSlop={6}>
        <Text style={{ fontSize: 12, color: c.accent, fontWeight: "600" }}>撤销</Text>
      </Pressable>
      <IconButton c={c} name="X" label="关闭" size={13} onPress={onDismiss} />
    </View>
  );
}

export function ListScroll({ children }: { children: ReactNode }) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 24, gap: 2 }} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}
