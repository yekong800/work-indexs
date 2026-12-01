import type { PluginServerContext } from "@getpaseo/plugin/server";
import { indexSettings } from "./shared/model";

/** The index is one host-scoped settings document; every edit happens in the client. */
export default function contribute(server: PluginServerContext) {
  server.registerSettings(indexSettings);
  console.log("[work-indexs] server ready");
  return () => {};
}
