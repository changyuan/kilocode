import { execSync } from "child_process"
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, "..")
const srcDir = path.join(rootDir, "src")

// Metadata for supported platforms
const SUPPORTED_TARGETS = [
    "linux-x64",
    "linux-arm64",
    "darwin-arm64",
    "darwin-x64",
    "win32-x64",
]

const TARGET_TO_PKG = {
    "linux-x64": ["@lancedb/lancedb", "@lancedb/lancedb-linux-x64-gnu"],
    "linux-arm64": ["@lancedb/lancedb", "@lancedb/lancedb-linux-arm64-gnu"],
    "darwin-x64": ["@lancedb/lancedb", "@lancedb/lancedb-darwin-x64"],
    "darwin-arm64": ["@lancedb/lancedb", "@lancedb/lancedb-darwin-arm64"],
    "win32-x64": ["@lancedb/lancedb", "@lancedb/lancedb-win32-x64-msvc"],
}

/**
 * Builds a VSIX for a specific target
 */
async function buildTarget(target, env, version, dateRange, binDir, vsceCmd) {
    const targetSuffix = target ? `.${target}` : ""
    const vsixName = `UDA_${dateRange}.P${version}.${env}${targetSuffix}.vsix`
    const outPath = path.join(binDir, vsixName)

    console.log(`\n=========================================================`)
    console.log(`🏗️  Building Target: ${target || "default"}`)
    console.log(`📦 Output: ${vsixName}`)

    // Important: Use a custom directory name (native_lib) because vsce --no-dependencies 
    // hard-ignores anything named "node_modules"
    const nativeLibDir = path.join(srcDir, "native_lib")
    const tempDir = path.join(rootDir, "temp_pack")

    try {
        // Clean up and recreate native_lib
        if (fs.existsSync(nativeLibDir)) fs.rmSync(nativeLibDir, { recursive: true, force: true })
        fs.mkdirSync(nativeLibDir, { recursive: true })
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true })

        if (target) {
            const pkgs = TARGET_TO_PKG[target] || []
            for (const pkg of pkgs) {
                console.log(`  - Fetching ${pkg} for offline support...`)

                // Download and extract to native_lib using npm pack
                const tarballName = execSync(`npm pack ${pkg}`, { cwd: tempDir, encoding: 'utf-8' }).trim()
                const tarballPath = path.join(tempDir, tarballName)
                const destFolder = path.join(nativeLibDir, pkg)
                fs.mkdirSync(destFolder, { recursive: true })

                execSync(`tar -xzf "${tarballPath}" -C "${destFolder}" --strip-components=1`)
                fs.unlinkSync(tarballPath)
            }
        }

        console.log(`  - Packaging via vsce...`)
        const targetArg = target ? `--target ${target}` : ""

        // Use --no-dependencies to avoid pnpm/workspace protocol issues.
        // Since our binaries are in "native_lib" (not "node_modules"), vsce will include them.
        execSync(`${vsceCmd} package ${targetArg} --no-dependencies --out "${outPath}"`, {
            cwd: srcDir,
            stdio: "inherit",
        })

        const stats = fs.statSync(outPath)
        console.log(`✅ Success: ${vsixName} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`)
    } catch (error) {
        console.error(`❌ Failed build for ${target}: ${error.message}`)
    } finally {
        // Clean up temp pack dir
        if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true })
    }
}

async function main() {
    const packageJsonPath = path.join(srcDir, "package.json")
    const packageData = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"))
    const version = packageData.version
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, "0")
    const dateRange = `${year}.${month}`

    // Usage: pnpm vsix -- [ENV] [TARGET]
    const env = process.argv[2] || process.env.BUILD_ENV || "DEV"
    const inputTarget = process.argv[3]

    const binDir = path.join(rootDir, "bin")
    if (!fs.existsSync(binDir)) fs.mkdirSync(binDir, { recursive: true })

    let vscePath = path.join(rootDir, "node_modules", ".bin", "vsce")
    if (!fs.existsSync(vscePath)) vscePath = path.join(srcDir, "node_modules", ".bin", "vsce")
    const vsceCmd = fs.existsSync(vscePath) ? vscePath : "npx @vscode/vsce"

    if (inputTarget) {
        await buildTarget(inputTarget, env, version, dateRange, binDir, vsceCmd)
    } else {
        console.log(`🌟 No target specified. Generating VSIX for ALL supported platforms...`)
        for (const target of SUPPORTED_TARGETS) {
            await buildTarget(target, env, version, dateRange, binDir, vsceCmd)
        }
    }
}

main()
