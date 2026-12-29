/* Runs in the test container: downloads a real version from Mojang with the core of the launcher, starts it on a screen that
   does not exist and takes a picture. There is no account here, so the game runs in the demo mode of Mojang itself. The app has
   no such switch: only this file asks for it.   node tools/box/game.mjs <version> <fabric: yes|no> <seconds> */
import { execFileSync } from 'node:child_process'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Launcher } from '../../src/core/launcher.js'

const [version, fabric, seconds = '60'] = process.argv.slice(2)
const home = process.env.GAMES ?? '/games', out = process.env.OUT ?? '/out', name = `${version}${fabric === 'yes' ? '-fabric' : ''}`
await mkdir(out, { recursive: true })
const host = { online: () => true, safe: () => true, close: x => x, open: x => x }
const x = await new Launcher({ home: join(home, 'home'), folder: join(home, 'files'), config: { clientId: '' }, version: '0.1.0', host }).begin()
await x.set({ memory: 1536 })
const player = { id: '0'.repeat(32), name: 'Player', token: '0', offline: false }
const loader = fabric === 'yes' ? { kind: 'fabric', version: (await x.fabric(version))[0] } : null
const { id } = await x.create({ name, version, loader })
if (loader && process.env.MOD) console.log('mods', await x.addMod(id, process.env.MOD))
const phases = {}; let last = '', since = Date.now()
x.on('progress', job => { if (job.phase !== last) { last = job.phase; since = Date.now() } phases[job.phase] = { files: undefined, megabytes: Math.round(job.total / 1e6), seconds: (Date.now() - since) / 1000 } })
x.on('problem', p => console.log('PROBLEM', p))
// CLICKS="3=636,606 4=…": after the third picture a click at this place
const clicks = Object.fromEntries((process.env.CLICKS ?? '').split(' ').filter(Boolean).map(c => c.split('=')))
let ended = null; x.on('ended', e => { ended = e })
await x.work('play', id, async job => {
    const found = await x.prepare(x.instances.get(id), job)
    console.log(name, 'ready', JSON.stringify(phases), 'java', found.program)
    job.step('start')
    await x.start(x.instances.get(id), { ...found, account: player, features: { is_demo_user: true } })
})
const shot = n => { try { execFileSync('import', ['-window', 'root', join(out, `${name}-${n}.png`)]) } catch (e) { console.log('no picture', e.message) } }
for (let i = 1; i <= Number(seconds) / 10 && !ended; i++) { await new Promise(go => setTimeout(go, 10000)); shot(i); const at = clicks[i]; if (at) try { execFileSync('xdotool', ['mousemove', ...at.split(','), 'click', '1']) } catch (e) { console.log(e.message) } }
console.log(name, ended ? `ended ${JSON.stringify(ended)}` : 'still runs', 'state', JSON.stringify(x.state().running))
if (!ended) { x.stop(id); while (!ended) await new Promise(go => setTimeout(go, 100)); console.log('stopped', JSON.stringify(ended)) }
const log = await readFile(x.instances.log(id), 'utf8'); await writeFile(join(out, `${name}.log`), log)
console.log(log.split('\n').slice(0, 12).join('\n')); console.log('... lines', log.split('\n').length, 'files', (await readdir(join(home, 'files'))).join(' '))
process.exit(ended?.crashed ? 1 : 0)
