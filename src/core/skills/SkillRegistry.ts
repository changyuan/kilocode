import fs from "fs/promises"
import matter from "gray-matter"
import * as os from "os"
import * as path from "path"

import { directoryExists, getGlobalRooDirectory, getProjectRooDirectoryForCwd } from "../../services/roo-config"

import type { SkillIndex, SkillMeta, SkillSource } from "./types"

const SKILL_MD = "SKILL.md"

type ScanOptions = {
	cwd: string
}

type SkillFrontmatter = {
	name?: unknown
	description?: unknown
}

function isValidSkillName(name: string): boolean {
	// Per Anthropic docs: lowercase letters, digits, hyphens; max 64; no reserved words.
	if (!name || name.length > 64) return false
	if (!/^[a-z0-9-]+$/.test(name)) return false
	if (name.includes("anthropic") || name.includes("claude")) return false
	return true
}

function isValidSkillDescription(description: string): boolean {
	if (!description || !description.trim()) return false
	if (description.length > 1024) return false
	return true
}

async function readSkillMetaFromDir(skillDir: string, source: SkillSource): Promise<SkillMeta | null> {
	const skillMdPath = path.join(skillDir, SKILL_MD)
	let raw: string
	try {
		raw = await fs.readFile(skillMdPath, "utf-8")
	} catch {
		return null
	}

	const parsed = matter(raw)
	const data = parsed.data as SkillFrontmatter
	const name = typeof data.name === "string" ? data.name.trim() : ""
	const description = typeof data.description === "string" ? data.description.trim() : ""

	if (!isValidSkillName(name) || !isValidSkillDescription(description)) {
		return null
	}

	return {
		name,
		description,
		absoluteDir: skillDir,
		absoluteSkillMdPath: skillMdPath,
		source,
	}
}

async function listImmediateSubdirs(dir: string): Promise<string[]> {
	try {
		const entries = await fs.readdir(dir, { withFileTypes: true })
		return entries.filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name))
	} catch {
		return []
	}
}

export class SkillRegistry {
	private cached?: { key: string; index: SkillIndex }

	async getIndex(options: ScanOptions): Promise<SkillIndex> {
		const key = await this.computeCacheKey(options.cwd)
		if (this.cached?.key === key) {
			return this.cached.index
		}

		const index = await this.scan(options)
		this.cached = { key, index }
		return index
	}

	private async computeCacheKey(cwd: string): Promise<string> {
		const dirs = this.getSkillRoots(cwd)
		const stats = await Promise.all(
			dirs.map(async ({ dir }) => {
				try {
					const s = await fs.stat(dir)
					return `${dir}:${s.mtimeMs}`
				} catch {
					return `${dir}:missing`
				}
			}),
		)
		return stats.join("|")
	}

	private getSkillRoots(cwd: string): Array<{ dir: string; source: SkillSource; priority: number }> {
		const home = os.homedir()
		const builtinKilo = path.join(__dirname, "skills")
		const projectKilo = path.join(getProjectRooDirectoryForCwd(cwd), "skills")
		const projectClaude = path.join(cwd, ".claude", "skills")
		const globalKilo = path.join(getGlobalRooDirectory(), "skills")
		const globalClaude = path.join(home, ".claude", "skills")

		// Lower priority number loads first; higher overrides.
		return [
			{ dir: builtinKilo, source: "builtin_kilocode", priority: 0 },
			{ dir: globalClaude, source: "global_claude", priority: 1 },
			{ dir: globalKilo, source: "global_kilocode", priority: 2 },
			{ dir: projectClaude, source: "project_claude", priority: 3 },
			{ dir: projectKilo, source: "project_kilocode", priority: 4 },
		]
	}

	private async scan(options: ScanOptions): Promise<SkillIndex> {
		const byName = new Map<string, SkillMeta>()
		const roots = this.getSkillRoots(options.cwd)

		// Scan low->high priority so later entries override.
		for (const root of roots.sort((a, b) => a.priority - b.priority)) {
			if (!(await directoryExists(root.dir))) continue
			const dirs = await listImmediateSubdirs(root.dir)
			for (const skillDir of dirs) {
				const meta = await readSkillMetaFromDir(skillDir, root.source)
				if (!meta) continue
				byName.set(meta.name, meta)
			}
		}

		return { byName }
	}
}
