/* Crash Doctor for a server: what the logs and crash reports say, in plain words, with a button for what helps. */
import { h, icon, button, size } from '../dom.js'
import { get, go } from '../store.js'
import { ask, attempt, state, toast } from '../parts.js'
import { copy, find, isOn } from '../local.js'
import { offHint, plate, waiting, when } from '../plates.js'

const VERDICT = { cause: ['bad', 'The reason was found', ''], unknown: ['wait', 'It crashed, but the reason is not clear', 'The last errors are below. Copy the report and show it to somebody who knows the plugin or mod.'], problems: ['wait', 'It runs, with a few problems', 'None of these stops the server.'], clear: ['ok', 'Nothing is wrong', 'The log and the reports have no error the Crash Doctor knows.'] }
const SURE = { certain: 'Sure', likely: 'Likely', possible: 'Possible' }
/* The pages of the panel, and where the same thing is here */
const PAGES = { backups: ['Backups', { tab: 'backups' }], config: ['Server Config', { tab: 'kit', part: 'config' }], console: ['Console', { tab: 'console' }], files: ['Files', { tab: 'files' }], mods: ['Mods', { tab: 'addons' }], plugins: ['Plugins', { tab: 'addons' }], network: ['Network', { tab: 'network' }], startup: ['Startup', { tab: 'kit', part: 'start' }], versions: ['Versions', { tab: 'kit', part: 'software' }], worlds: ['Worlds', { tab: 'worlds' }] }

export default id => {
    const node = h('div', { class: 'stack' })
    let alive = true, before = '', choice = null
    node.append(waiting('Reading logs and crash reports'))
    const to = more => go('host', { id, ...more })
    const act = (x, one, on) => {
        if (x.kind === 'page') { const at = PAGES[x.page]; if (!at || (at[1].tab === 'addons' && !one.addons) || (one.proxy && ['config', 'worlds'].includes(x.page))) return null; return button(at[1].tab === 'addons' ? (one.addons === 'mods' ? 'Mods' : 'Plugins') : at[0], { icon: 'chevron-right', onclick: () => to(at[1]) }) }
        if (x.kind === 'edit' || x.kind === 'folder') { const parts = x.path.split('/').filter(Boolean), file = x.kind === 'edit' ? parts.pop() : null; return button(file ? `Edit ${file}` : 'Open the folder', { icon: file ? 'pencil' : 'folder', onclick: () => to({ tab: 'files', way: parts.join('/'), ...file && { file } }) }) }
        if (x.kind === 'disable-plugin') return x.jar?.state === 'on' ? button(`Switch ${x.plugin} off`, { icon: 'x', disabled: on, onclick: async () => { if (await ask({ title: `Switch ${x.plugin} off?`, text: `${x.jar.file} stays in the folder but is not loaded any more. You can switch it on again under ${one.addons === 'mods' ? 'Mods' : 'Plugins'}.`, yes: 'Switch off' }) && await attempt('kit:switchOff', id, x.plugin, x.file)) { toast(`${x.plugin} is off`); read() } } }) : x.jar?.state === 'off' ? state('off', `${x.plugin} is off already`) : null
        return null
    }
    const lines = x => h('div', { class: 'log-cut text' }, h('p', { class: 'from' }, x.source), x.lines.map(y => h('p', { class: y.hit ? 'hit' : '' }, x.numbered && h('span', {}, String(y.n)), y.text)))
    const read = async () => {
        const x = await attempt('kit:crash', id, choice), one = find(id)
        if (!alive || !x || !one) return
        choice = x.choice
        const on = isOn(one), [light, word, text] = VERDICT[x.verdict], pick = h('select', { class: 'input', 'aria-label': 'What is looked at', onchange: () => { choice = pick.value; read() } }, h('option', { value: 'live', selected: x.choice === 'live' }, 'The last run'), x.files.map(y => h('option', { value: y.id, selected: y.id === x.choice }, `${y.name}, ${when(y.at)}, ${size(y.size)}`)))
        node.replaceChildren(...[
            h('div', { class: 'tools' }, pick, button('Look again', { icon: 'refresh', onclick: read }), button('Copy the report', { icon: 'copy', onclick: () => copy(x.report, 'Report copied') })),
            h('section', { class: 'plate' }, h('div', { class: 'body' }, h('div', { class: 'verdict' }, state(light, word), x.time && h('small', { class: 'hint' }, when(x.time))), text && h('p', { class: 'hint' }, text), h('p', { class: 'hint' }, x.read.length ? `Read: ${x.read.map(y => `${y.name} (${y.lines} lines)`).join(', ')}` : 'There is no log yet. Start the server once.'))),
            on && x.found.some(y => y.actions.some(z => z.kind === 'disable-plugin')) && offHint(one, 'Stop the server to switch something off.'),
            ...x.found.map((y, i) => h('section', { class: 'plate' }, h('header', {}, h('h2', {}, y.title), h('span', { class: 'badge' }, SURE[y.confidence] ?? y.confidence), y.fatal && h('span', { class: 'badge bad' }, 'Stops the server')), h('div', { class: 'body' }, h('p', {}, y.explanation), y.steps.length > 0 && h('ol', { class: 'points' }, y.steps.map((z, n) => h('li', {}, h('span', { class: 'count' }, String(n + 1)), z))),
                h('div', { class: 'row' }, y.actions.map(z => act(z, one, on))), y.evidence.length > 0 && h('details', { open: !i }, h('summary', {}, 'The lines that say it'), y.evidence.map(lines))))),
            x.loose?.length > 0 && x.verdict === 'unknown' && plate('The last errors', h('div', { class: 'body' }, x.loose.map(lines))),
            x.verdict === 'clear' && h('section', { class: 'plate' }, h('div', { class: 'none' }, icon('stethoscope'), h('b', {}, 'All good'), h('p', {}, 'When the server crashes, come back here first.'))),
        ].filter(Boolean))
    }
    read()
    return { node, stop: () => { alive = false }, set: () => { const key = `${find(id)?.state}${!!get().job}`; if (before && key !== before) read(); before = key } }
}
