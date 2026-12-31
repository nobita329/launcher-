/* The single player worlds of an instance: a backup with one click, back again next to the old one, and a server from one. */
import { h, icon, button, day, size } from '../dom.js'
import { call, get, go } from '../store.js'
import { attempt, dialog, notice, running, toast } from '../parts.js'

export const worldsOf = one => {
    const list = h('div', { class: 'body' }, h('p', { class: 'hint' }, 'Looking for worlds')), busy = () => running(one.id) || !!get().job
    const box = dialog(close => {
        const draw = async () => {
            try {
                const { worlds, backups } = await call('worldsOf', one.id)
                list.replaceChildren(...[busy() && h('p', { class: 'hint' }, 'Stop the game or wait for the download to make backups.'),
                    worlds.length ? h('div', { class: 'picks' }, worlds.map(x => h('div', { class: 'pick still' }, h('span', { class: 'tile' }, icon('world')), h('span', {}, h('b', {}, x.name), h('small', {}, [x.version && `Minecraft ${x.version}`, x.mode, x.played && `played ${day(x.played)}`].filter(Boolean).join('  ·  '))), h('span', { class: 'row' }, button('Back up', { icon: 'archive', disabled: busy(), 'aria-label': `Back up ${x.name}`, onclick: async () => { list.querySelectorAll('button').forEach(y => { y.disabled = true }); if (await attempt('backupWorld', one.id, x.token)) toast(`${x.name} is backed up`); else close(); draw() } }), button('With friends', { icon: 'server-2', 'aria-label': `Make a server from ${x.name}`, onclick: () => { close(); go('create', { fresh: true, from: { kind: 'save', token: x.token }, title: x.name, version: x.version }) } }))))) : h('p', {}, 'This instance has no single player world yet.'),
                    backups.length && h('span', { class: 'label' }, 'Backups'), backups.length && h('div', { class: 'picks' }, backups.map(x => h('div', { class: 'pick still' }, h('span', { class: 'tile' }, icon('archive')), h('span', {}, h('b', {}, x.file.replace(/ \d{4}-\d\d-\d\d \d\d-\d\d-\d\d\.zip$/, '')), h('small', {}, `${day(x.time)}, ${new Date(x.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}  ·  ${size(x.size)}`)), button('Bring back', { disabled: busy(), 'aria-label': `Bring back ${x.file}`, onclick: async () => { const name = await attempt('bringWorld', one.id, x.file); if (name) toast(`It is in your worlds as "${name}"`); else close(); draw() } }))))].filter(Boolean))
            } catch (error) { list.replaceChildren(notice(error)) }
        }
        draw()
        return h('div', {}, h('header', {}, h('h2', {}, `Worlds of ${one.name}`), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))), list)
    })
    box.classList.add('wide')
}
