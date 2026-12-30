/* Makes the still pictures in src/ui/img from the drawing code in art/. Needed only when the pictures should change. */
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const out = fileURLToPath(new URL('../src/ui/img/', import.meta.url))
const bundle = await build({ stdin: { contents: `export * from './art/valley.ts'; export * from './art/friends.js'`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'iife', globalName: 'art' })
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage()
p.on('pageerror', e => console.error(e)); p.on('console', m => console.log(m.text()))
await p.setContent('<canvas></canvas>')
await p.addScriptTag({ content: bundle.outputFiles[0].text })
const save = async (name, run, args, quality) => {
    const url = await p.evaluate(async ([run, args, quality]) => {
        const c = document.createElement('canvas'); await art[run](c, ...args)
        return c.toDataURL(quality === 'png' ? 'image/png' : 'image/webp', quality)
    }, [run, args, quality])
    const data = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(out + name, data); console.log(name, data.length)
}
for (const time of ['night', 'day']) await save(`valley-${time}.webp`, 'valley', ['radhey host', time, 1280, 760, 1.5, 180], .82)
for (const name of ['wait', 'five', 'wave', 'look']) await save(`friends-${name}.webp`, 'friends', [name, 480, 400, 8], .92)
await b.close()
