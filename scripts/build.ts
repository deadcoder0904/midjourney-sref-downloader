import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function getBuildEnv() {
  const TARGET = 'chrome'
  const PROD = process.env.NODE_ENV === 'production'
  const scriptDir = path.dirname(fileURLToPath(import.meta.url))
  const ROOT = path.resolve(scriptDir, '..')
  const OUT_BASE = path.resolve(ROOT, 'dist')
  const DIST = path.resolve(OUT_BASE, TARGET)
  const ENTRIES = [
    ['src/background/service-worker.ts', 'background.js'],
    ['src/content/content.ts', 'content.js'],
    ['src/popup/popup.ts', 'popup.js'],
    ['src/offscreen/offscreen.ts', 'offscreen.js'],
  ]
  return { TARGET, PROD, OUT_BASE, DIST, ENTRIES }
}

async function clean(dist: string, outBase: string) {
  await rm(dist, { recursive: true, force: true })
  await mkdir(outBase, { recursive: true })
  await mkdir(dist, { recursive: true })
}

async function bundle(env: ReturnType<typeof getBuildEnv>) {
  await Promise.all(
    env.ENTRIES.map(async ([entrypoint, output]) => {
      const result = await Bun.build({
        entrypoints: [entrypoint],
        outdir: env.DIST,
        target: 'browser',
        minify: env.PROD,
        sourcemap: env.PROD ? 'none' : 'external',
        naming: { entry: output },
      })
      if (!result.success) throw new Error(`Could not bundle ${entrypoint}`)
    })
  )
}

async function runTailwind(input: string, output: string, prod: boolean) {
  await mkdir(path.dirname(output), { recursive: true })
  const args = [
    'x',
    '@tailwindcss/cli',
    '-i',
    input,
    '-o',
    output,
    '--content',
    'src/**/*.{html,ts,tsx,js}',
  ]
  if (prod) args.push('--minify')
  const proc = Bun.spawn({ cmd: ['bun', ...args], stdout: 'inherit', stderr: 'inherit' })
  const code = await proc.exited
  if (code !== 0) throw new Error(`[css] Tailwind failed for ${input}`)
}

async function css(env: ReturnType<typeof getBuildEnv>) {
  await runTailwind('src/styles/popup.css', path.join(env.DIST, 'styles/popup.css'), env.PROD)
}

async function html(env: ReturnType<typeof getBuildEnv>) {
  await Promise.all([
    cp('src/popup/popup.html', path.join(env.DIST, 'popup.html')),
    cp('src/offscreen/offscreen.html', path.join(env.DIST, 'offscreen.html')),
  ])
}

async function icons(env: ReturnType<typeof getBuildEnv>) {
  // Generate icons fresh each build after cleaning
  const proc = Bun.spawn({
    cmd: ['bun', 'run', 'scripts/generate-icons.ts'],
    stdout: 'inherit',
    stderr: 'inherit',
    env: { ...process.env, ICONS_OUT_DIR: path.join(env.DIST, 'icons') },
  })
  const code = await proc.exited
  if (code !== 0) throw new Error('[icons] generation failed')
}

async function manifest(env: ReturnType<typeof getBuildEnv>) {
  const pkg = JSON.parse(await readFile(path.resolve('package.json'), 'utf8'))
  const basePath = path.resolve('manifests', `manifest.${env.TARGET}.json`)
  const base = JSON.parse(await readFile(basePath, 'utf8'))
  // Enrich with version from package.json
  const merged = { ...base, version: pkg.version ?? '1.0.0' }
  await writeFile(path.join(env.DIST, 'manifest.json'), JSON.stringify(merged, null, 2))
}

async function main() {
  const env = getBuildEnv()
  await clean(env.DIST, env.OUT_BASE)
  await icons(env)
  await Promise.all([bundle(env), css(env), html(env)])
  await manifest(env)
  console.log(`[build] Done for ${env.TARGET} (${env.PROD ? 'prod' : 'dev'})`)
}

await main()
