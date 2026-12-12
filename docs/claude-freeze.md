# Claude Code 侧停更记录

**状态：暂停更新（2026-12-12 起）。** pi 版继续迭代；Claude Code 插件不再改动，
除下面「允许的例外」外不接受任何修改。

## 标记点

| 用途 | Hash | 提交 | 时间 |
|---|---|---|---|
| **停更冻结点**（含 pi 版落地，Claude 侧已验收） | `93a4b69cee61d1533ddd222a578e0041bfe6a7e7` | `fix(pi): scroll the panel, and reach the construction view` | 2026-12-12 09:16 +0800 |
| **最后一个纯 Claude 提交**（pi 工作之前） | `bfe6b426c5d696b82aa2d5b0e3fd95c5306ce8ae` | `fix(war/construction): 和约写入编年史，升级座数取整（PT-119/PT-120）` | 2026-10-27 20:35 +0800 |
| Git tag | `claude-frozen-2026-12-12` → `93a4b69` | — | — |

**分析起点怎么选：**

- 查「pi 移植把 Claude 侧改动了什么」→ `git diff bfe6b42 93a4b69 -- engine/ view/ hooks/ statusline/ types/ .claude-plugin/`
- 查「Claude 侧最后一次可运行状态」→ checkout `bfe6b42`（纯 Claude，无 pi 层）
- 查「停更后 Claude 侧是否被人动过」→ `git diff 93a4b69 HEAD -- engine/ view/ hooks/ statusline/ types/ .claude-plugin/`

## 冻结时 Claude 侧的状态与证据

- `claude plugin test .` → **744 / 744 通过**，81 个文件
- `claude plugin validate .` → 通过（仅有既存的 informational warnings：hooks 调用的 `$` 成员清单、state 读写键）
- 插件版本 **0.1.248**（`plugin.json` 与 `marketplace.json` 同步）

## `bfe6b42..93a4b69` 对 Claude 侧的改动（共 7 文件，全部行为中立）

| 文件 | 改动 | 性质 |
|---|---|---|
| `engine/ai.ts` | `import type { EngineInterface } from 'claude-code'` → `EnginePort`（项目内） | 纯类型 |
| `engine/save.ts` | 同上，`EngineInterface` → `EnginePort`（6 处） | 纯类型 |
| `hooks/commands.ts` | `helpText` 的 import 改为 `../view/help` | 纯 import 路径 |
| `view/help.ts` | **新增**：从 `view/panels/shared.tsx` 迁出 `helpText()` | 代码搬家，内容一字未改 |
| `view/panels/shared.tsx` | 删除 `helpText()` 定义，改为 `export { helpText } from '../help'` | 代码搬家，重导出保持原 import 路径可用 |
| `.claude-plugin/plugin.json` | 版本号 | 版本号 |
| `.claude-plugin/marketplace.json` | 版本号 | 版本号 |

没有任何逻辑、数值、面板布局或 prompt 文本被修改；`hooks/` 的工具与命令层零改动。
数值透明性另有一处硬证据：同一 seed 36 个月，纯引擎路径与 pi 路径四位浮点完全一致
（见 `pi/README.md` 的镜像关）。

## 允许的例外（仍可动 Claude 侧）

1. **修 Claude 侧缺陷**：用户明确要求时。请从 `bfe6b42` 或 tag `claude-frozen-2026-12-12`
   起建分支分析，不要在 pi 迭代分支上顺手改。
2. **共享引擎的数值/平衡修正**：`engine/` 是两端共用，改它必然同时影响 Claude。
   这类改动必须同时跑 `claude plugin test .` 与 pi 侧 `pi/tests/run.mjs`。
3. **版本号自增**：`.githooks/pre-commit` 每次提交都会 bump，属既有机制，不算「更新」。

## 恢复更新时怎么做

```bash
git switch -c claude/resume-$(date +%Y%m%d) claude-frozen-2026-12-12
# 或纯 Claude 基线：
git switch -c claude/resume-$(date +%Y%m%d) bfe6b42
```

然后先跑一遍 `claude plugin validate . && claude plugin test .`，确认基线仍是 744/744
再改代码——避免把「停更期间 pi 侧引入的共享层变化」误判成自己的 bug。

## 相关

- pi 版说明：`pi/README.md`
- 未结玩法问题：`docs/playtest-issues.md`（PT-121 为停更时唯一 open 条目）
- 历史决策：`docs/adr/`、`docs/plans/`