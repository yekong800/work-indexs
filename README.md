# 工作索引（work-indexs）

一个 [Paseo](https://paseo.sh) 插件。连接的主机多、文件夹多、会话多的时候，用自定义区域整理 project 和会话，用「我的关注」只看自己关心的会话。

## 功能

- **右侧 Explorer 面板「工作索引」**：按区域、活跃、我的关注浏览会话，点一下跳过去，跳转后面板跟随。当前会话卡上可以改区域、加关注。
- **「我的关注」标签**：按「项目 → 会话」两层目录列出你关注的项目和会话，跨所有主机，进行中的排在最前。
- **顶部「我的关注」按钮**：每个工作区顶部都有，显示关注数量和进行中状态，点开浮层快速搜索、筛选和跳转。
- **会话重命名**：会话行的「⋯」菜单里可以重命名或恢复默认名称，左侧原生列表同步显示。
- **整理页**：左侧栏「工作索引」。Project 和会话两层区域、规则视图、多选批量移动、一步撤销。
- **多主机汇总**：插件只需装在一台主机上，就能读取 App 连接的所有主机的会话，区域可以跨主机。离线主机的归类会保留。
- **个人空间**：多人共用一台 Daemon 时，每人选自己的空间，区域、关注和「我的」路径范围互不影响。桌面版每台电脑记住自己用的空间。
- **不碰真实文件**：只记录 project / 会话 ID 和区域的对应关系，不移动、不改名任何文件夹或会话。

## 安装

需要 Paseo 0.15 或更高版本。在运行 Daemon 的机器上执行：

```bash
paseo plugin install github:yekong800/work-indexs --ref v0.4.2
```

也可以在 App 的「设置 → 插件」里粘贴 `github:yekong800/work-indexs`。装好后重新加载 App，左侧栏会出现「工作索引」。

升级到最新发布版本：

```bash
paseo plugin update work-indexs
```

指定版本或回滚：

```bash
paseo plugin update work-indexs --ref v0.4.1
```

不要回滚到 0.2.0 以前的版本：0.2.0 改了数据格式，旧版本读不懂新数据。

### 用 AI 安装（Skill）

仓库里的 [`buddy-plugin/`](buddy-plugin) 是一个插件包，里面有安装用的 Skill。加载到 Claude Code 或 Codex 后，对 AI 说「安装工作索引插件」「更新工作索引」「卸载工作索引」即可。它会先查看状态、说明影响，确认后再操作，移除前自动备份数据。

- **Kinyo Buddy 组织工具**：「导入插件包」填 `https://github.com/yekong800/work-indexs/tree/main/buddy-plugin`；只发 Skill 时填 `https://github.com/yekong800/work-indexs/tree/main/buddy-plugin/skills/work-indexs`。
- **自己的 Claude Code**：把 `buddy-plugin/skills/work-indexs/` 复制到 `~/.claude/skills/work-indexs/`。
- **不经过 AI**：`node buddy-plugin/skills/work-indexs/scripts/work-indexs.mjs status`，其余命令见 [SKILL.md](buddy-plugin/skills/work-indexs/SKILL.md)。

## 第一次使用

1. 打开左侧栏的「工作索引」，按提示新建这台电脑的空间，或沿用已有空间。
2. 点左上角空间旁的设置，在「我的范围」里填上自己的目录前缀。多人共用的 Daemon 上，这一步能让别人的会话不出现在你的列表里。
3. 在工作区右侧 Explorer 点「+」，添加「工作索引」或「我的关注」。

## 数据存在哪里

- 区域、关注和路径范围存在安装插件的那台 Daemon 的插件设置里：`~/.paseo/plugin-settings/work-indexs/index.json`。升级不影响它，`paseo plugin remove` 会删除它，移除前请先备份。
- 「这台电脑用哪个空间」记在桌面 App 的本机存储里。手机端没有本机存储，需要手动选空间。

## 开发

```bash
npm install
npm run typecheck   # TypeScript
npm test            # 单元测试（shared/）
npm run audit       # 检查是否用了不跨平台的 DOM API
```

本地试装：

```bash
paseo plugin install /path/to/work-indexs
paseo plugin reload work-indexs   # 改代码后
```

更新记录见 [CHANGELOG.md](CHANGELOG.md)。

## 目录

| 路径 | 内容 |
|---|---|
| `shared/model.ts` | 数据模型和设置文档定义 |
| `shared/logic.ts` | 归属判断、视图、分组、区域编辑（纯函数） |
| `shared/parse.ts` | Paseo 列表条目的容错解析 |
| `client/directory.ts` | 读取各主机的 project / workspace / agent 列表并订阅变化 |
| `client/store.ts` | 串行保存队列、撤销、个人空间 |
| `client/panel.tsx` | 右侧面板 |
| `client/organize.tsx` | 整理页 |
| `index.client.tsx` / `index.server.ts` | 入口注册 |
| `buddy-plugin/` | 组织工具 / Claude Code / Codex 插件包，内含安装 Skill |

## 许可

[Apache License 2.0](LICENSE)。可以自由使用、修改和分发，包括商用；分发时需附上许可证和 [NOTICE](NOTICE)，并注明修改过的文件。0.7.1 之前的版本按 MIT 发布。
