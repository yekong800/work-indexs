import { Icon } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { FOLLOW_OFF_SVG, FOLLOW_ON_SVG } from "../shared/svg";

/** Fixed amber so followed items stand out in both light and dark themes. */
export const FOLLOW_COLOR = "#F5A524";

/** Bookmark: filled amber when followed, outlined grey otherwise. */
export function FollowIcon({ on, size = 14, offColor }: { on: boolean; size?: number; offColor: string }) {
  return <Icon icon={{ svg: on ? FOLLOW_ON_SVG : FOLLOW_OFF_SVG }} size={size} color={on ? FOLLOW_COLOR : offColor} />;
}

/** Bookmark + count badge; renders nothing for zero. */
export function FollowCount({ count, size = 11 }: { count: number; size?: number }) {
  if (count <= 0) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 99, backgroundColor: `${FOLLOW_COLOR}22` }}>
      <FollowIcon on size={size - 1} offColor={FOLLOW_COLOR} />
      <Text style={{ fontSize: size, color: FOLLOW_COLOR, fontWeight: "600" }}>{count}</Text>
    </View>
  );
}
