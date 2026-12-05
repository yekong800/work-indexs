---
name: work-indexs
description: 安装、更新、卸载 Paseo / Kinyo Buddy 插件「工作索引」（work-indexs，github:yekong800/work-indexs）。用户说「安装工作索引」「更新工作索引插件」「卸载工作索引」「工作索引装好了吗」「work-indexs 插件」，或要把它改为从 GitHub 安装时使用。
---

# 工作索引插件：安装与维护

「工作索引」是一个 Paseo 插件：用自定义区域整理 project 和会话，用「我的关注」只看自己关心的会话，可以汇总多台主机。代码在 https://github.com/yekong800/work-indexs ，Apache-2.0 许可。

所有操作都通过本 Skill 自带的脚本完成，不要手写 `paseo plugin` 命令，也不要直接改 `~/.paseo/config.json`。

```bash
node "<本 Skill 目录>/scripts/work-indexs.mjs" <命令> [--ref vX.Y.Z] [--yes]
```

| 命令 | 作用 |
|---|---|
| `status` | 查看 Paseo 版本、是否已安装、来源、版本、最新发布、数据文件 |
| `install` | 从 GitHub 安装（默认最新发布版，可用 `--ref` 指定） |
| `update` | 更新已从 GitHub 安装的插件，先自动备份数据 |
| `switch` | 把目录或其他来源的安装改为 GitHub 来源：备份 → 移除 → 安装 → 恢复数据 |
| `uninstall` | 备份数据后移除插件 |
| `backup` | 只备份数据 |

## 必须遵守的流程

1. **先运行 `status`。** 把结果用一两句话告诉用户：装没装、什么版本、有没有新版。
2. **改动前先确认。** `install`、`update`、`switch`、`uninstall` 会改动这台机器上的 Paseo Daemon，所有连接这台 Daemon 的人都会受影响。先不带 `--yes` 运行一次，脚本只会演练并说明将要做什么。把这段说明告诉用户，用户明确同意后，再带 `--yes` 运行。用户在请求里已经明确说了「安装」「更新到 vX」等具体动作时，可以视为同意，但仍要先告诉用户会影响共用这台 Daemon 的人。
3. **只在运行 Daemon 的机器上执行。** 脚本操作的是本机的 `paseo` 命令所连的 Daemon。如果用户要装到另一台主机，请用户在那台主机上的会话里操作。
4. **不要做的事。** 不要重启或停止 Paseo Daemon；不要动其他插件；不要删除 `~/.paseo/work-indexs-backups/` 里的备份。
5. **完成后核对。** 脚本最后会确认插件状态是 running。把版本和后续步骤告诉用户：重新加载 App，左侧栏打开「工作索引」，按提示选择这台电脑的空间，并在空间设置里填自己的目录前缀。

## 常见情况

- **提示找不到 paseo**：当前会话不在运行 Daemon 的机器上，或 `paseo` 不在 PATH。不要尝试自己安装 Paseo，告诉用户原因。
- **Paseo 低于 0.15**：无法安装，请用户升级 Kinyo Buddy / Paseo。
- **连不上 GitHub**：`status` 会显示内置的默认版本。`install` 和 `update` 需要 Daemon 能访问 GitHub；失败时把错误原文告诉用户，稍后重试，不要换用其他来源。
- **已经安装但来源不是 GitHub**（例如作者本机从目录安装）：`update` 会拒绝。除非用户明确要求改为 GitHub 来源，否则保持不动。
- **数据**：区域、关注和路径范围存在 `~/.paseo/plugin-settings/work-indexs/index.json`。升级不影响它；移除插件会删除它，所以脚本会先备份到 `~/.paseo/work-indexs-backups/`。
- **回滚**：`update --ref` 指定旧版本即可，但不要低于 v0.2.0（0.2.0 改了数据格式）。
