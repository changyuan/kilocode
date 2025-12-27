export type SkillSource =
	| "project_kilocode"
	| "project_claude"
	| "global_kilocode"
	| "global_claude"
	| "builtin_kilocode"

export type SkillMeta = {
	name: string
	description: string
	/** Absolute path to the skill directory containing SKILL.md */
	absoluteDir: string
	/** Absolute path to SKILL.md */
	absoluteSkillMdPath: string
	source: SkillSource
}

export type SkillIndex = {
	/** Map key is the skill name (frontmatter `name`) */
	byName: Map<string, SkillMeta>
}

export type SkillActivationState = {
	activatedSkillNames: Set<string>
}
