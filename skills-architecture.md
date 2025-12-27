# Agent Skills (Claude-style) — KiloCode Implementation

## Goal

Bring Claude Code / Agent SDK style **Agent Skills** into KiloCode with:

- **Filesystem-based discovery**
- **4-directory priority override**
- **Progressive disclosure** (metadata always; SKILL.md body only when triggered)
- **UI suggestions** to help users reference skills

## Skill Format (Aligned with Anthropic)

Each skill is a directory containing a required `SKILL.md`:

```
<skill-name>/
  SKILL.md
  scripts/        (optional)
  references/     (optional)
  assets/         (optional)
```

`SKILL.md` begins with YAML frontmatter (Level 1, always loaded):

```yaml
---
name: your-skill-name
description: What it does and when to use it
---
```

The markdown body is Level 2 (loaded only when the skill is activated).

## Discovery & Priority

We scan **four** skills roots and merge by `name` (frontmatter `name`) with **override priority**:

1. `<workspace>/.kilocode/skills` (highest)
2. `<workspace>/.claude/skills`
3. `~/.kilocode/skills`
4. `~/.claude/skills` (lowest)

Implementation detail: load low→high, `Map.set(name, meta)` so later overrides earlier.

## Progressive Disclosure Model

We mirror Anthropic’s 3 levels:

1. **Metadata (always in system prompt)**
    - Only `name` + `description`
    - Cheap, lets the model know which skills exist and when to use them
2. **Instructions (SKILL.md body; loaded when triggered)**
    - Only loaded for the specific skills activated for this message
3. **Bundled resources (scripts/references/assets; loaded/executed on demand)**
    - Not preloaded; referenced via absolute paths inside the injected instructions

## Activation (Gradual / Progressive)

We keep per-task state:

- `activatedSkillNames: Set<string>`

On each user message:

1. **Explicit activation**
    - `@skill:<name>` or `@skills:<name>`
    - `/skill <name>` (UI inserts this)
2. **Soft activation**
    - Lightweight scoring against `name` and `description`

To ensure progressive loading, we enforce:

- `maxNewSkillsPerMessage = 1`

So the model only receives **at most one new skill body per user message**.

## Prompt Injection Points

Injection is done in the extension’s request path (not in the UI input).

- The system prompt always includes a `<agent_skills>` section containing metadata for all discovered skills.
- When new skills activate for the current user message, the system prompt additionally includes a `<activated_agent_skills>` section containing the activated SKILL.md bodies.

This guarantees:

- UI input stays clean
- activation is deterministic
- progressive disclosure is enforced

## UI Suggestions

The webview receives `agentSkills` metadata from the extension state.
In the chat input context menu, skills appear as suggestions and insert `/skill <name>`.
This gives users a discoverable, explicit way to trigger a skill without typing the name.

## Key Modules

- `src/core/skills/SkillRegistry.ts`

    - Scans the 4 roots
    - Parses YAML frontmatter via `gray-matter`
    - Produces `SkillIndex` (metadata only)

- `src/core/skills/SkillActivator.ts`

    - Parses explicit mentions
    - Soft-matches and applies the per-message activation budget

- `src/core/skills/skillPromptSections.ts`

    - Renders metadata section
    - Reads SKILL.md body (frontmatter removed) for activated skills

- `src/core/task/Task.ts`

    - Appends the skills metadata + activated bodies to the system prompt before `api.createMessage(...)`

- `src/core/webview/ClineProvider.ts`

    - Publishes `agentSkills` metadata into webview `ExtensionState`

- `webview-ui/src/components/chat/ChatTextArea.tsx`
    - Adds skills to queryItems and inserts `/skill <name>` on selection

## Notes / Future Extensions

- Make `maxNewSkillsPerMessage` configurable via settings
- Add file watcher to refresh registry when skills change
- Improve scoring with aliases/tags (optional extra frontmatter fields)
