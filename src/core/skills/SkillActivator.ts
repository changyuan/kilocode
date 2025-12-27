import type { SkillIndex, SkillMeta, SkillActivationState } from "./types"

export type SkillActivationResult = {
	newlyActivated: SkillMeta[]
	requestedNames: string[]
}

const DEFAULT_MAX_NEW_SKILLS_PER_MESSAGE = 1

function parseExplicitSkillMentions(text: string): string[] {
	// Support: @skill:<name> or @skills:<name>
	const out: string[] = []
	const re = /@skills?:([a-z0-9-]{1,64})/g
	let m: RegExpExecArray | null
	while ((m = re.exec(text)) !== null) {
		out.push(m[1])
	}
	return Array.from(new Set(out))
}

function scoreSkill(textLower: string, skill: SkillMeta): number {
	// Minimal heuristic: exact name mention boosts; description keyword overlap is light.
	let score = 0
	const name = skill.name
	if (textLower.includes(name)) score += 10

	// Token-ish match for description words (cheap).
	const words = skill.description
		.toLowerCase()
		.split(/[^a-z0-9-]+/)
		.filter((w) => w.length >= 4 && w.length <= 24)
	const unique = new Set(words)
	for (const w of unique) {
		if (textLower.includes(w)) score += 1
	}
	return score
}

export class SkillActivator {
	activateForUserMessage(
		index: SkillIndex,
		state: SkillActivationState,
		userMessageText: string,
		options?: { maxNewSkillsPerMessage?: number },
	): SkillActivationResult {
		const maxNew = options?.maxNewSkillsPerMessage ?? DEFAULT_MAX_NEW_SKILLS_PER_MESSAGE
		const requestedNames = parseExplicitSkillMentions(userMessageText)
		const newlyActivated: SkillMeta[] = []

		// 1) Explicit requests bypass budget, but still de-dupe.
		for (const name of requestedNames) {
			const skill = index.byName.get(name)
			if (!skill) continue
			if (state.activatedSkillNames.has(name)) continue
			state.activatedSkillNames.add(name)
			newlyActivated.push(skill)
		}

		// 2) If explicit mention happened, don't auto-activate more (keeps behavior predictable).
		if (requestedNames.length > 0) {
			return { newlyActivated, requestedNames }
		}

		// 3) Soft matching with budget.
		const textLower = userMessageText.toLowerCase()
		const scored: Array<{ skill: SkillMeta; score: number }> = []
		for (const skill of index.byName.values()) {
			if (state.activatedSkillNames.has(skill.name)) continue
			const score = scoreSkill(textLower, skill)
			if (score <= 0) continue
			scored.push({ skill, score })
		}

		scored.sort((a, b) => b.score - a.score)
		for (const { skill } of scored.slice(0, maxNew)) {
			state.activatedSkillNames.add(skill.name)
			newlyActivated.push(skill)
		}

		return { newlyActivated, requestedNames }
	}
}
