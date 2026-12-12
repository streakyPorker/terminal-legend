# 终末传奇 · pi 版

同一套游戏引擎，两个宿主。`engine/` 与 `view/format.ts` 是纯 TypeScript，`hooks/`
是工具与命令层；它们通过一个名为 `$` 的宿主对象取用外部能力。本目录提供 pi 的这一半，
Claude Code 插件那一侧保持原样、行为冻结。

## 安装与启用：常驻 0 token，工具懒加载

15 个 `v3_*` 工具的声明序列化 **14,877 字符**（约 8,000 tokens）。如果它们常驻，
每个 pi 会话的 system prompt 都会被撑大，包括完全不玩游戏的会话。所以：

- 扩展本身可以常驻（命令 + 事件回调），**常驻成本实测 0 token**；
- 15 个工具全部 `defaultActive: false`，只有你敲 `/v3` 之后才激活；
- GM 的 narrator prompt（1,237 字符）也只在工具激活后注入。

实测（同一目录、同一模型，`/plen` 探针取 `ctx.getSystemPrompt()`）：

| 状态 | system prompt | 激活的游戏工具 |
|---|---|---|
| 不加载扩展 | 6,834 字符 | 0 |
| 加载但未 `/v3` | **6,834 字符** | 0 |
| `/v3 run 1` 之后 | 8,122 字符 | 15 |

即：**不玩的时候一分钱不花**。玩的时候多出约 8,122 − 6,834 = 1,288 字符的
narrator 段，加上 14,877 字符的工具声明（工具声明由 pi 在 system prompt 之外单独
下发，所以不计入上面的数字）。

### 推荐：全局安装（因为常驻免费）

```bash
ln -sfn /home/developer/gaming/terminal-legend/pi ~/.pi/agent/extensions/terminal-legend
```

软链指向 `pi/` 而不是仓库根：pi 把一个「含 `index.ts` 的目录」当作一个扩展，
而仓库根是 Claude 插件的根（`hooks/` 必须留在那里，插件才加载得起来）。

### 或者只要在游戏仓库里生效

仓库里有 `.pi/extensions/terminal-legend -> ../../pi`（`.gitignore` 里，本地便利）。
只有在游戏仓库启动 pi 才会加载，需要一次 `pi -a` 授权：

```bash
cd /home/developer/gaming/terminal-legend && pi -a
```

### 或者完全不装

```bash
pi -e /home/developer/gaming/terminal-legend/pi/index.ts
```

### 工具什么时候激活

- 任何 `/v3 <子命令>`（除 `end` / `help`）都会激活工具；
- `/v3 end` 会把工具收回未激活状态；
- 激活只在**当前会话**有效，新会话重新从一开始的零成本状态。

所以对话里直接说「推进一月」之前，先敲一次 `/v3 status`（或直接 `/v3 next`）；
否则模型手里没有这些工具。

## 玩法

```
/v3 new [国家]      开一局（默认 QING）
/v3 next            批准并推进一月
/v3 run [月数]       托管：由本会话逐月推进
/v3 panel           打开交互面板（Tab 切页、数字直达、n 推进、q 关闭）
/v3 status | save | load | help
```

对话里也可以直接下令，模型作为 GM 调用 `v3_*` 工具改世界。工具名是裸名
（`v3_status`、`v3_action`……），与 GM prompt 里写的完全一致。

## 与 Claude 版的差异

| 方面 | Claude 版 | pi 版 |
|---|---|---|
| 模型选择 | 插件选项 `aiModel`（haiku / sonnet / opus） | 跟随会话当前模型，不提供覆盖 |
| 秘书 | 独立 subagent（`$.agent.spawn`，独立上下文） | 无子 agent 通道；`/v3 run` 用 `pi.sendUserMessage` 自驱动逐月推进 |
| 面板 | 常驻 Pane + Ink 元素与按钮 | 按需 overlay + 键盘，按钮变按键 |
| 状态行 | Claude statusline 协议 | `setStatus` + 编辑器上方的 widget |
| 存档 | `<当前项目>/.terminal-legend/save.json` | 同左（两端可接着同一局玩） |

模型那一行是刻意的：Claude 的 `haiku` 这类别名在 pi 里没有对应物，做一张映射表
只会把「哪个模型在替你下决策」变成猜谜。秘书那一条是因为 pi 没有进程内 subagent
传输层，而自驱动循环顺带就是 36 个月验收要用的机制——生产和验收同一条路径。

## 测试

pi 侧的测试用自带的小运行器，不依赖任何包：

```bash
cd /home/developer/gaming/terminal-legend
JITI_PATH=<pi 包内>/node_modules/jiti/lib/jiti.mjs \
  /home/developer/.nvm/versions/node/v22.23.2/bin/node pi/tests/run.mjs
```

- 文件名必须是 `*.spec.ts`，**不能是 `*.test.ts`**：`claude plugin test .` 会扫描
  目录下所有 `*.test.ts`，而这个运行器的 case 不是 Claude kit 的 `test()` 形式，
  会被判成 "the file did not load"，把 Claude 侧测试全部拖红。
- `run.mjs <filter>` 只跑路径含该子串的文件。

Claude 侧不受影响，仍然：

```bash
claude plugin validate .
claude plugin test .
```

## 目录

| 路径 | 作用 |
|---|---|
| `../platform.ts` | 引擎需要的宿主能力（模型调用、项目根、三个文件操作） |
| `dollar.ts` | Claude 形状的 `$` 在 pi 上的实现（状态、模型、fs、UI） |
| `index.ts` | 扩展入口：注册工具与 `/v3`、注入 GM prompt、HUD、自驱动 |
| `devtools.ts` | 开发用 soak / 烟测工具（`v3_dev_soak`、`v3_dev_smoke`），`PI_LEGEND_DEV=1` 时由 `index.ts` 注册 |
| `render/width.ts` | 列宽测量与裁剪（本地实现，面板层可脱离 pi 测试） |
| `render/kit.ts` | 面板排版原语：heading / stat / meter / table / rule |
| `render/panels/*.ts` | 17 个面板的逐面板移植（语义对齐，布局用 kit 重排） |
| `render/panel.ts` | 交互宿主：tab 栏、按键、快照重载 |
| `render/tabs.ts` | tab 注册表 |
| `tests/` | `.spec.ts` 与运行器 |

## 验收

三关：

1. `claude plugin test .` 全绿（证明引擎抽接口没有碰坏 Claude 侧）；
2. `node pi/tests/run.mjs` 全绿；
3. 自主扮演大清推满 36 个月，六条不变量零违规：数值无 NaN/Infinity、
   人口与 GDP 非负、国库不越界（一年收入为限）、建造队列不永久卡死、
   无未捕获异常与工具报错、事件日志无同月重复、AI 国家不集体停摆。

第 3 关用 `v3_dev_soak`：

```bash
PI_LEGEND_DEV=1 pi -e ./pi/index.ts -p \
  "调用 v3_dev_soak，months=36, seed=18360101, liveEvents=true"
```

开发工具必须由 `index.ts` 在同一模块图里注册（上例用环境变量开启），**不要**写成
第二个 `-e`：pi 给每个 `-e` 独立的模块实例，第二个入口会拿到自己那份
`pi/dollar.ts`，于是 soak 推进的世界和工具看到的世界不是同一个。

`seed` 固定即可复现同一局；`/v3 new` 缺省仍用时间戳做种子。