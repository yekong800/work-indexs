import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Zones exist per level: projects and sessions (a session is one Paseo workspace). */
export const LevelSchema = z.enum(["project", "session"]);
export type Level = z.infer<typeof LevelSchema>;

export const ZoneSchema = z.object({
  id: z.string().min(1),
  level: LevelSchema,
  name: z.string().trim().min(1).max(40),
  color: z.string().min(1),
});
export type Zone = z.infer<typeof ZoneSchema>;

/**
 * One person's index. The daemon is shared by several people on this machine and Paseo 0.15 only
 * offers host-scoped settings, so each person picks their own space instead of sharing one index.
 */
export const SpaceSchema = z.object({
  name: z.string().trim().min(1).max(24),
  zones: z.array(ZoneSchema).default([]),
  /**
   * Item key → zone id. Keys are `serverId|itemId` (see itemKey) so one index can span hosts.
   * Keys without a host prefix come from the single-host version and belong to the home host.
   */
  assign: z
    .object({
      project: z.record(z.string(), z.string()).default({}),
      session: z.record(z.string(), z.string()).default({}),
    })
    .prefault({}),
  /** Starred item keys. Paseo's SDK exposes no pin setter, so stars live here. */
  pinned: z.array(z.string()).default([]),
  /** Legacy single-host prefixes; they apply to the home host until moved into hostScopes. */
  scopes: z.array(z.string()).default([]),
  /** serverId → absolute path prefixes that count as "mine" there. Missing or empty means everything. */
  hostScopes: z.record(z.string(), z.array(z.string())).default({}),
  hideSystem: z.boolean().default(true),
  activeHours: z.number().int().min(1).max(168).default(24),
});
export type Space = z.infer<typeof SpaceSchema>;

export const IndexDocSchema = z.object({
  spaces: z.record(z.string(), SpaceSchema).default({}),
  /** Space opened by the sidebar entry when nothing else says which one. */
  lastSpace: z.string().nullable().default(null),
});
export type IndexDoc = z.infer<typeof IndexDocSchema>;

export const indexSettings = defineSettings({
  id: "index",
  scope: "host",
  version: 1,
  schema: IndexDocSchema,
});

export const DEFAULT_SPACE_ID = "default";

export function emptySpace(name = "默认"): Space {
  return SpaceSchema.parse({ name });
}

export const ZONE_COLORS = ["#7c8cff", "#3ecf8e", "#f5b84a", "#f06a6a", "#c084fc", "#38bdf8", "#f472b6", "#94a3b8"] as const;
