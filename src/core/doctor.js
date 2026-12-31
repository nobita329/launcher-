/* The Crash Doctor: reads what the game wrote before it stopped, and says in plain words what it was, how sure that is and
   what to do. The same idea as in the panel, for the game on this computer. */
import { open, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

/* The end of a file is enough: the reason stands there, and logs can be very long */
const tail = async (path, most = 600000) => {
    const file = await open(path, 'r').catch(() => null)
    if (!file) return ''
    try { const { size } = await file.stat(); const data = Buffer.alloc(Math.min(size, most)); await file.read(data, 0, data.length, size - data.length); return data.toString('utf8') } finally { await file.close() }
}
const newest = async (folder, fits, since) => {
    const all = await Promise.all((await readdir(folder).catch(() => [])).filter(x => fits.test(x)).map(async name => ({ path: join(folder, name), time: (await stat(join(folder, name)).catch(() => null))?.mtimeMs ?? 0 })))
    return all.filter(x => x.time >= since).sort((a, b) => b.time - a.time)[0]?.path
}
export const gather = async ({ game, log, played }) => {
    const since = (played ?? 0) - 60000
    const [report, hard] = await Promise.all([newest(join(game, 'crash-reports'), /\.txt$/, since), newest(game, /^hs_err_pid\d+\.log$/, since)])
    const own = join(game, 'logs', 'latest.log'), fresh = ((await stat(own).catch(() => null))?.mtimeMs ?? 0) >= since
    return (await Promise.all([log, fresh && own, report, hard].filter(Boolean).map(x => tail(x)))).filter(Boolean).join('\n')
}

const flat = text => text.toLowerCase().replace(/[^a-z0-9]/g, '')
/* The file of a mod, by the short name that stands in the logs */
const fileOf = (mods, id, title = '') => mods.find(x => x.on && [x.title, x.file].some(y => y && [id, title].filter(Boolean).some(z => flat(z).length > 2 && flat(y).startsWith(flat(z)))))
const lineOf = (text, at) => text.slice(text.lastIndexOf('\n', at) + 1, (text.indexOf('\n', at) + 1 || text.length + 1) - 1).trim().slice(0, 260)
const DRIVER = /#\s+C\s+\[(ig\w+icd\d*|igxelpicd\d*|nvoglv\d+|atio\w+|amdxx\w*)[^\]]*\]/i

export const examine = (all, { memory, mods = [], newestMod = null } = {}) => {
    // very long lines hold no reason, and searching them would take minutes
    const text = all.split('\n').map(x => x.slice(0, 1000)).join('\n')
    const out = [], said = new Set()
    const say = (key, found) => { if (!said.has(key)) { said.add(key); out.push(found) } }
    // Fabric writes exactly what it misses
    for (const x of text.matchAll(/Mod '([^'\n]+)' \(([\w-]+)\)[^\n]{0,80}? requires ([^\n]{0,200}?) of (?:mod )?(?:'([^'\n]+)' \()?([\w-]+)\)?, (which is missing|but only the wrong version is present)/g)) {
        const [, title, id, wish, name, need, what] = x
        const other = name ?? need
        if (need === 'java') { say('java', { sure: 'sure', title: `${title} needs another Java`, text: 'Go back to the automatic Java in Settings, or remove this mod.', line: lineOf(text, x.index), action: { kind: 'java' } }); continue }
        if (need === 'minecraft') { say(`mc-${id}`, { sure: 'sure', title: `${title} is made for another version of Minecraft`, text: 'Switch it off, or get the file for the version of this instance.', line: lineOf(text, x.index), action: fileOf(mods, id, title) && { kind: 'off', file: fileOf(mods, id, title).file, name: title } }); continue }
        say(`need-${need}`, what === 'which is missing' ? { sure: 'sure', title: `${other} is missing`, text: `${title} does not run without it. Add it, and the game starts again.`, line: lineOf(text, x.index), action: { kind: 'find', words: other.replace(/-/g, ' ') } }
            : { sure: 'sure', title: `${other} has the wrong version`, text: `${title} wants ${wish}. Add ${other} again to get the newest file for this instance.`, line: lineOf(text, x.index), action: { kind: 'find', words: other.replace(/-/g, ' ') } })
    }
    for (const x of text.matchAll(/Mod '([^'\n]+)' \(([\w-]+)\)[^\n]{0,80}? (?:is incompatible with|breaks) [^\n]{0,200}?(?:mod )?'([^'\n]+)' \(([\w-]+)\)/g)) say(`pair-${x[2]}`, { sure: 'sure', title: `${x[1]} and ${x[3]} do not work together`, text: 'Switch one of the two off.', line: lineOf(text, x.index), action: fileOf(mods, x[2], x[1]) && { kind: 'off', file: fileOf(mods, x[2], x[1]).file, name: x[1] } })
    const hit = (rule, key, found) => { const x = rule.exec(text); if (x) say(key, { line: lineOf(text, x.index), ...found(x) }) }
    hit(/java\.lang\.OutOfMemoryError|There is insufficient memory for the Java Runtime/, 'memory', () => ({ sure: 'sure', title: 'The game ran out of memory', text: `It has ${(memory / 1024).toFixed(1)} GB now. Give it 1 or 2 GB more, or remove large mods.`, action: { kind: 'memory' } }))
    hit(/could not reserve enough space|invalid maximum heap size|Java heap too large/i, 'heap', () => ({ sure: 'sure', title: 'The computer has less free memory than the game asked for', text: 'Lower the memory of the game, or close other programs.', action: { kind: 'memory' } }))
    hit(/Unrecognized (?:VM )?option|Conflicting collector combinations|Multiple garbage collectors selected|Improperly specified VM option|VM option '[^'\n]+' is experimental/, 'options', () => ({ sure: 'sure', title: 'One of the Java options does not work', text: 'Empty the field "Java options" in the settings of this instance.' }))
    if (!['options', 'heap', 'memory'].some(x => said.has(x))) hit(/Error occurred during initialization of VM\s+([^\n]+)/, 'options', x => ({ sure: 'likely', title: 'Java could not start with these settings', text: 'Empty the field "Java options" in the settings of this instance, and lower the memory of the game.', line: x[1].trim(), action: { kind: 'memory' } }))
    hit(/UnsupportedClassVersionError/, 'java', () => ({ sure: 'sure', title: 'The Java is too old for this version or mod', text: 'Go back to the automatic Java in Settings.', action: { kind: 'java' } }))
    hit(DRIVER, 'driver', x => ({ sure: 'likely', title: 'The driver of the graphics card failed', text: `The error is in ${x[1]}, a file of the driver. Install the newest driver from the maker of the card.` }))
    hit(/GLFW error 6554[23]|does not appear to support OpenGL|Pixel format not accelerated/i, 'driver', () => ({ sure: 'sure', title: 'The graphics driver does not offer OpenGL', text: 'Install the newest driver from the maker of the card, and restart the computer.' }))
    hit(/There is not enough space on the disk|No space left on device/i, 'disk', () => ({ sure: 'sure', title: 'The disk is full', text: 'Make space and start again. The world may have lost its last minutes.' }))
    hit(/Mixin apply (?:for mod ([\w-]+) )?failed[^\n]*?(?:from mod ([\w-]+))?|InjectionError[^\n]*from mod ([\w-]+)/, 'mixin', x => { const id = x[1] ?? x[2] ?? x[3] ?? /from mod ([\w-]+)/.exec(text.slice(x.index, x.index + 1500))?.[1], file = id && fileOf(mods, id); return { sure: 'likely', title: id ? `The mod ${file?.title ?? id} does not fit` : 'One of the mods does not fit', text: 'It changes a part of the game that looks different in this version, or that another mod changes too.', action: file && { kind: 'off', file: file.file, name: file.title ?? file.file } } })
    hit(/Suspected Mods?:\s*(?!None|NONE)([^\n(]+?)\s*\(([\w-]+)\)/, 'suspect', x => { const file = fileOf(mods, x[2], x[1]); return { sure: 'likely', title: `${x[1]} is involved`, text: 'The crash report of the game names this mod.', action: file && { kind: 'off', file: file.file, name: x[1] } } })
    hit(/NoSuchMethodError|NoSuchFieldError|NoClassDefFoundError|ClassNotFoundException/, 'wrong', () => ({ sure: 'maybe', title: 'A mod looks for something that is not there', text: 'Usually it is made for another version, or something it needs is missing.' }))
    if (!out.length && newestMod) out.push({ sure: 'maybe', title: `${newestMod.title ?? newestMod.file} came last`, text: 'The log names no reason. Switching off the newest mod is the quickest test.', action: { kind: 'off', file: newestMod.file, name: newestMod.title ?? newestMod.file } })
    const order = ['sure', 'likely', 'maybe']
    return out.map(({ action, ...x }) => ({ ...x, action: action || null })).sort((a, b) => order.indexOf(a.sure) - order.indexOf(b.sure)).slice(0, 6)
}
