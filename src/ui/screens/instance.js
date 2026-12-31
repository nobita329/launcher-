import { h, icon, button, ago, day } from '../dom.js'
import { get, go } from '../store.js'
import { tile, stateOf, versionOf, playButton, running, attempt, ask, toast, problemPlace, notice } from '../parts.js'
import { doctor } from './doctor.js'
import { worldsOf } from './worlds.js'
import { versionFields } from './new.js'
import { memory } from './settings.js'
import { textField } from '../fields.js'

export default ({ id }) => {
    const { instances, settings, job } = get()
    const one = instances.find(x => x.id === id)
    if (!one) return { node: h('div', { class: 'in' }, notice({ title: 'This instance is gone', text: 'It was deleted.' }, { kind: 'warn', action: button('All instances', { onclick: () => go('instances') }) })) }
    const problem = problemPlace()
    const busy = running(id) || job?.instance === id
    const name = h('input', { class: 'input', id: 'name', value: one.name, maxlength: 40, autocomplete: 'off', spellcheck: 'false' })
    const older = h('p', { class: 'hint', hidden: true }, 'This version is older. Worlds that were opened in the newer one may not open any more. Make a copy of them first.')
    const mods = h('p', { class: 'hint', hidden: true }, 'Mods are made for one version. Look through them after this change.')
    const fields = versionFields(one, () => {
        const list = fields.list()?.versions ?? [], next = fields.read()
        mods.hidden = !next || !one.loader || next.version === one.version
        older.hidden = !next || list.findIndex(x => x.id === next.version) <= list.findIndex(x => x.id === one.version)
    })
    const own = h('input', { type: 'checkbox', checked: !!one.memory })
    const slider = memory(one.memory ?? settings.memory, () => {})
    slider.input.disabled = !own.checked
    own.addEventListener('change', () => { slider.input.disabled = !own.checked; if (!own.checked) slider.set(settings.memory) })
    let options = (one.jvm ?? []).join(' ')
    const save = async event => {
        event.preventDefault()
        const picked = fields.read()
        if (await attempt('change', id, { name: name.value.trim() || one.name, ...picked, memory: own.checked ? slider.value() : null, jvm: options })) toast('Saved')
    }
    const line = (sign, title, text, run, more = {}) => h('button', { type: 'button', class: `list-row ${more.class ?? ''}`, disabled: more.disabled, onclick: run }, icon(sign), h('span', {}, title, text && h('small', {}, text)))
    return { stop: problem.stop, node: h('div', { class: 'in' },
        h('button', { type: 'button', class: 'back', onclick: () => go('instances') }, icon('chevron-left'), 'Instances'),
        h('div', { class: 'stack' },
            h('div', { class: 'hero', style: { margin: 0 } }, h('div', { class: 'hero-unit' }, h('div', { class: 'hero-in' }, tile(id, 192),
                h('div', { style: { 'min-width': 0 } }, h('h1', { title: one.name }, one.name), h('p', {}, versionOf(one)), stateOf(one)), playButton(one, true)))),
            problem,
            h('div', { class: 'two' },
                h('form', { class: 'plate', onsubmit: save }, h('header', {}, h('h2', {}, 'Settings')),
                    h('div', { class: 'body' }, h('div', { class: 'field' }, h('label', { for: 'name' }, 'Name'), name), fields.nodes, older, mods,
                        h('div', { class: 'field' }, slider.node, h('label', { class: 'check hint' }, own, 'Its own amount instead of the one in Settings')),
                        h('details', { open: !!options }, h('summary', {}, 'Java options'), textField('Options', options, x => { options = x }, { placeholder: '-XX:+UseZGC', maxlength: 2000, hint: 'Only if you know them. Empty is right for almost everybody.' }))),
                    h('footer', {}, busy && h('span', { class: 'hint', style: { 'margin-right': 'auto' } }, 'Stop the game or the download first.'), h('button', { class: 'btn btn-main', disabled: busy }, 'Save changes'))),
                h('div', { class: 'stack' },
                    h('section', { class: 'plate' }, line('puzzle', 'Mods', one.loader ? 'Find and switch off mods' : 'Needs Fabric', () => go('mods', { id })),
                        line('bolt', 'One-click sets', one.loader ? 'More FPS, HUD, zoom, minimap, voice chat' : 'Needs Fabric', () => go('mods', { id, sets: true })),
                        line('world', 'Worlds', 'Back up, or play one with friends', () => worldsOf(one)),
                        line('folder', 'Open folder', 'Worlds, screenshots, resource packs', () => attempt('openFolder', id)),
                        line('file-text', 'Open the last log', 'What the game wrote', () => attempt('openLog', id), { disabled: !one.played }),
                        line('stethoscope', 'Crash Doctor', one.crashed ? 'Find out why the game stopped' : 'Looks for problems in the last log', () => doctor(one), { disabled: !one.played }),
                        one.ready ? line('refresh', 'Check all files', 'Downloads again what is damaged', async () => { if (await attempt('repair', id)) toast('All files are fine') }, { disabled: busy || !!job })
                            : line('download', 'Download the game', 'Before you play. It needs no sign-in', async () => { go('home', { instance: id }); if (await attempt('repair', id)) toast('The game is downloaded') }, { disabled: busy || !!job }),
                        line('trash', 'Delete instance', 'With its worlds', async () => {
                            if (await ask({ title: `Delete ${one.name}?`, text: 'Its worlds, screenshots, settings and mods go to the recycle bin of this computer.', yes: 'Delete instance', bad: true })) { if (await attempt('remove', id)) { go('instances'); toast('Instance deleted') } }
                        }, { class: 'bad', disabled: busy })),
                    h('dl', { class: 'plate facts' }, h('div', {}, h('dt', {}, 'Created'), h('dd', {}, day(one.created))), h('div', {}, h('dt', {}, 'Last played'), h('dd', {}, one.played ? ago(one.played).replace('Played ', '').replace(/^./, x => x.toUpperCase()) : 'Not yet'))))))) }
}
