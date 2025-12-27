import fs from "fs/promises"

import type { SkillIndex, SkillMeta } from "./types"

export function renderSkillsMetadataSection(index: SkillIndex): string {
	const skills = Array.from(index.byName.values()).sort((a, b) => a.name.localeCompare(b.name))
	if (skills.length === 0) return ""

	const lines = skills.map((s) => `- ${s.name}: ${s.description}`)
	return [
		"\n\n<agent_skills>",
		"Installed skills (metadata only; load SKILL.md body on demand):",
		...lines,
		"</agent_skills>",
	].join("\n")
}

export function renderActivatedSkillsSection(activated: SkillMeta[], bodiesByName: Map<string, string>): string {
	if (activated.length === 0) return ""
	const chunks: string[] = ["\n\n<activated_agent_skills>"]

	for (const skill of activated) {
		const body = bodiesByName.get(skill.name)
		if (!body) continue
		chunks.push(`\n## Skill: ${skill.name}\n(from ${skill.absoluteDir})\n\n${body.trim()}\n`)
	}

	chunks.push("</activated_agent_skills>")
	return chunks.join("\n")
}

export async function readSkillBody(skill: SkillMeta): Promise<string> {
	const raw = await fs.readFile(skill.absoluteSkillMdPath, "utf-8")
	// Strip YAML frontmatter; body is after the first `---` block.
	// gray-matter is already in repo, but to keep this helper dependency-light we do a simple split.
	if (raw.startsWith("---")) {
		const second = raw.indexOf("\n---", 3)
		if (second !== -1) {
			return raw.slice(second + "\n---".length).trim()
		}
	}
	return raw.trim()
}
