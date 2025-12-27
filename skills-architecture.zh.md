# Agent 技能 (Claude 风格) — KiloCode 实现

## 目标

将 Claude Code / Agent SDK 风格的 **Agent 技能**引入 KiloCode，包含：

- **基于文件系统的发现机制**
- **4 目录优先级覆盖**
- **渐进式展示**（元数据始终加载；SKILL.md 正文仅在触发时加载）
- **UI 建议**帮助用户引用技能

## 技能格式（与 Anthropic 对齐）

每个技能是一个包含必需的 `SKILL.md` 的目录：

```
<技能名称>/
  SKILL.md
  scripts/        (可选)
  references/     (可选)
  assets/         (可选)
```

`SKILL.md` 以 YAML 前置元数据开始（第 1 级，始终加载）：

```yaml
---
name: 你的技能名称
description: 它的功能以及何时使用
---
```

Markdown 正文是第 2 级（仅在技能激活时加载）。

## 发现与优先级

我们扫描**四个**技能根目录，并按 `name`（前置元数据中的 `name`）合并，具有**覆盖优先级**：

1. `<workspace>/.kilocode/skills`（最高）
2. `<workspace>/.claude/skills`
3. `~/.kilocode/skills`
4. `~/.claude/skills`（最低）

实现细节：从低到高加载，使用 `Map.set(name, meta)`，使后来的覆盖先前的。

## 渐进式展示模型

我们镜像 Anthropic 的 3 个级别：

1. **元数据（始终在系统提示中）**
    - 仅包含 `name` + `description`
    - 轻量级，让模型知道哪些技能存在以及何时使用它们
2. **指令（SKILL.md 正文；触发时加载）**
    - 仅为此消息激活的特定技能加载
3. **捆绑资源（scripts/references/assets；按需加载/执行）**
    - 不预加载；通过注入指令内的绝对路径引用

## 激活（渐进式）

我们保持每个任务的状态：

- `activatedSkillNames: Set<string>`

在每个用户消息上：

1. **显式激活**
    - `@skill:<name>` 或 `@skills:<name>`
    - `/skill <name>`（UI 插入此）
2. **软激活**
    - 针对 `name` 和 `description` 的轻量级评分

为确保渐进式加载，我们强制执行：

- `maxNewSkillsPerMessage = 1`

因此模型每条用户消息**最多只接收一个新技能正文**。

## 提示注入点

注入在扩展的请求路径中完成（不在 UI 输入中）。

- 系统提示始终包含一个 `<agent_skills>` 部分，包含所有已发现技能的元数据。
- 当新技能为当前用户消息激活时，系统提示还包含一个 `<activated_agent_skills>` 部分，包含已激活的 SKILL.md 正文。

这保证了：

- UI 输入保持干净
- 激活是确定性的
- 渐进式展示得到执行

## UI 建议

Webview 从扩展状态接收 `agentSkills` 元数据。
在聊天输入上下文菜单中，技能作为建议出现并插入 `/skill <name>`。
这为用户提供了一种可发现、显式的方式来触发技能，而无需输入名称。

## 关键模块

- `src/core/skills/SkillRegistry.ts`

    - 扫描 4 个根目录
    - 通过 `gray-matter` 解析 YAML 前置元数据
    - 生成 `SkillIndex`（仅元数据）

- `src/core/skills/SkillActivator.ts`

    - 解析显式提及
    - 软匹配并应用每消息激活预算

- `src/core/skills/skillPromptSections.ts`

    - 渲染元数据部分
    - 为已激活技能读取 SKILL.md 正文（移除前置元数据）

- `src/core/task/Task.ts`

    - 在 `api.createMessage(...)` 之前将技能元数据 + 已激活正文附加到系统提示

- `src/core/webview/ClineProvider.ts`

    - 将 `agentSkills` 元数据发布到 webview `ExtensionState`

- `webview-ui/src/components/chat/ChatTextArea.tsx`
    - 将技能添加到 queryItems 并在选择时插入 `/skill <name>`

## 注意事项 / 未来扩展

- 通过设置使 `maxNewSkillsPerMessage` 可配置
- 添加文件监视器以在技能更改时刷新注册表
- 通过别名/标签改进评分（可选的前置元数据额外字段）
