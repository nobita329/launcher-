/* The Crash Doctor: what the log says, and a button that does something about it. */
import { h, icon, button } from '../dom.js'
import { call, go } from '../store.js'
import { attempt, dialog, friends, notice, state, toast } from '../parts.js'

const SURE = { sure: ['bad', 'Certain'], likely: ['wait', 'Likely'], maybe: ['off', 'Possible'] }
export const doctor = one => dialog(close => {
    const body = h('div', { class: 'body' }, h('p', { class: 'row hint', role: 'status' }, icon('refresh', 'spin'), 'Reading the log'))
    const help = ({ kind, file, name, words }) => ({
        off: () => button(`Switch ${name} off`, { onclick: async event => { event.currentTarget.disabled = true; if (await attempt('switchMod', one.id, file, false)) toast(`${name} is off. Try again now`); close() } }),
        find: () => button('Find it', { icon: 'search', kind: 'btn-main', onclick: () => { close(); go('mods', { id: one.id, words }) } }),
        memory: () => button('Change the memory', { onclick: () => { close(); go('instance', { id: one.id }) } }),
        java: () => button('Open Settings', { onclick: () => { close(); go('settings') } }),
    })[kind]?.()
    call('doctor', one.id).then(({ read, found }) => body.replaceChildren(...found.length ? found.map(x => h('section', { class: 'finding' }, h('div', { class: 'row' }, h('h3', {}, x.title), state(...SURE[x.sure])), h('p', {}, x.text), x.line && h('code', { class: 'path' }, x.line), x.action && help(x.action)))
        : [h('div', { class: 'none' }, friends('look'), h('b', {}, read ? 'Nothing suspicious in the log' : 'There is no log yet'), h('p', {}, read ? 'The game ended without a reason that the doctor knows. The log itself can say more.' : 'Play this instance once. When it stops with an error, ask again.'))]), error => body.replaceChildren(notice(error)))
    return h('div', {}, h('header', {}, h('h2', {}, `Crash Doctor: ${one.name}`), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))), body,
        h('footer', {}, button('Open the log', { icon: 'file-text', kind: 'btn-quiet', onclick: () => attempt('openLog', one.id) }), button('Close', { onclick: close })))
})
