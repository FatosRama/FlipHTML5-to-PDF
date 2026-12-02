// Runs vitest from a path with an upper-case drive letter.
// On Windows, a lowercase drive letter in the cwd (as VS Code terminals often use)
// makes vitest load its runner twice and every suite fails with
// "Cannot read properties of undefined (reading 'config')".
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const fixDrive = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase())
const cwd = fixDrive(process.cwd())
const vitest = join(cwd, 'node_modules', 'vitest', 'vitest.mjs')
const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], { cwd, stdio: 'inherit' })
process.exit(result.status ?? 1)
