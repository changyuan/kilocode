import * as os from "os"
import * as path from "path"
import fs from "fs/promises"

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

import { SkillRegistry } from "../SkillRegistry"

vi.mock("os", async () => {
	const actual = await vi.importActual<typeof import("os")>("os")
	return {
		...actual,
		homedir: vi.fn(() => actual.tmpdir()),
	}
})

async function writeSkill(root: string, name: string, description: string) {
	const dir = path.join(root, name)
	await fs.mkdir(dir, { recursive: true })
	await fs.writeFile(
		path.join(dir, "SKILL.md"),
		`---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`,
		"utf-8",
	)
}

describe("SkillRegistry", () => {
	const tmpRoot = path.join(os.tmpdir(), `kilocode-skill-test-${Date.now()}`)
	const projectRoot = path.join(tmpRoot, "project")

	beforeEach(async () => {
		await fs.mkdir(projectRoot, { recursive: true })
	})

	afterEach(async () => {
		await fs.rm(tmpRoot, { recursive: true, force: true })
	})

	it("loads skills with correct override priority (.kilocode > .claude > ~/.kilocode > ~/.claude)", async () => {
		const homeDir = os.homedir()
		const globalClaude = path.join(homeDir, ".claude", "skills")
		const globalKilo = path.join(homeDir, ".kilocode", "skills")
		const projectClaude = path.join(projectRoot, ".claude", "skills")
		const projectKilo = path.join(projectRoot, ".kilocode", "skills")

		await writeSkill(globalClaude, "my-skill", "from global claude")
		await writeSkill(globalKilo, "my-skill", "from global kilo")
		await writeSkill(projectClaude, "my-skill", "from project claude")
		await writeSkill(projectKilo, "my-skill", "from project kilo")

		const reg = new SkillRegistry()
		const idx = await reg.getIndex({ cwd: projectRoot })
		const skill = idx.byName.get("my-skill")
		expect(skill?.description).toBe("from project kilo")
		expect(skill?.source).toBe("project_kilocode")
	})
})
