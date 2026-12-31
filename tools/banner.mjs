/* The picture on top of the README and for links to the repository: docs/banner.png, 1280 x 640.
   node tools/banner.mjs   (docs/home.png has to be there, it is the screen inside) */
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'

const root = resolve(fileURLToPath(new URL('..', import.meta.url))), at = path => pathToFileURL(join(root, path)).href, page = join(root, 'work', 'banner.html')
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
// the corners of the launcher: two steps, no curve
const steps = n => `polygon(0 ${n}px, ${n}px ${n}px, ${n}px 0, calc(100% - ${n}px) 0, calc(100% - ${n}px) ${n}px, 100% ${n}px, 100% calc(100% - ${n}px), calc(100% - ${n}px) calc(100% - ${n}px), calc(100% - ${n}px) 100%, ${n}px 100%, ${n}px calc(100% - ${n}px), 0 calc(100% - ${n}px))`
await writeFile(page, `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Archivo; src: url("${at('src/ui/fonts/archivo-latin-wdth-normal.woff2')}"); font-weight: 100 900; font-stretch: 62% 125% }
@font-face { font-family: Plex; src: url("${at('src/ui/fonts/ibm-plex-sans-latin-400-normal.woff2')}"); font-weight: 400 }
@font-face { font-family: Plex; src: url("${at('src/ui/fonts/ibm-plex-sans-latin-600-normal.woff2')}"); font-weight: 600 }
* { box-sizing: border-box; margin: 0 }
body { width: 1280px; height: 640px; overflow: hidden; position: relative; background: #0a0a0b; color: #f4f4f4; font: 400 23px/1.45 Plex }
.words { position: absolute; left: 72px; top: 0; bottom: 0; width: 430px; display: flex; flex-direction: column; justify-content: center }
.words img { width: 92px; height: 92px; margin-bottom: 30px }
h1 { font: 800 66px/1 Archivo; font-stretch: 118%; letter-spacing: -.02em; margin-bottom: 24px }
p { color: #b4b4b8 }
.facts { margin-top: 30px; font-weight: 600; font-size: 19px; color: #f4f4f4 }
.edge { position: absolute; left: 556px; top: 72px; width: 860px; height: 700px; padding: 2px; background: #3a3a3e; clip-path: ${steps(16)} }
.edge img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: left top; clip-path: ${steps(15)} }
</style><div class="words"><img src="${at('build/icon.png')}" alt=""><h1>Radhey Launcher</h1><p>Minecraft: Java Edition. Single player, multiplayer and mods in one window.</p><p class="facts">Windows 64-bit, version ${version}</p></div><div class="edge"><img src="${at('docs/home.png')}" alt=""></div>`)
const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }))
const one = await browser.newPage({ viewport: { width: 1280, height: 640 } })
await one.goto(pathToFileURL(page).href); await one.evaluate(() => document.fonts.ready); await one.screenshot({ path: join(root, 'docs', 'banner.png') })
await browser.close(); await rm(page, { force: true })
console.log('docs/banner.png')
