# 工作索引 · 安装插件包

Kinyo Buddy「组织工具」/ Claude Code / Codex 插件包。里面只有一个 Skill：`skills/work-indexs`，用来安装、更新、卸载 Paseo 插件「工作索引」（本仓库根目录）。

## 「工作索引」能做什么

- **自定义区域**：把 project 和会话归到「跟进中」「待验收」等自己起名的区域。
- **我的关注**：右侧 Explorer 的「我的关注」标签只列你关注的会话，跨所有主机，进行中的排在最前。
- **边聊边切换**：右侧「工作索引」面板点一下就跳到那个会话，面板跟着走。
- **整理页**：多选批量移动、当前活跃 / 最近 7 天 / 未分区等视图、一步撤销。
- **多主机汇总**：一台主机安装，就能看到 App 连接的所有主机的会话。
- **多人与多电脑**：多人共用 Daemon 时按个人空间隔离；每台电脑记住自己的空间，数据互不同步。

## 安装

加载后对 AI 说「安装工作索引插件」「更新工作索引」「卸载工作索引」即可。AI 会先查看状态、说明影响，确认后再操作，移除前自动备份数据。

- 组织工具导入地址（插件包）：`https://github.com/yekong800/work-indexs/tree/main/buddy-plugin`
- 只导入 Skill：`https://github.com/yekong800/work-indexs/tree/main/buddy-plugin/skills/work-indexs`
- 不经过 AI：`node skills/work-indexs/scripts/work-indexs.mjs status`

Apache License 2.0，见 LICENSE 和 NOTICE。
