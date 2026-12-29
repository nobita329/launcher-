import { h, icon, button } from '../dom.js'
import { get } from '../store.js'
import { attempt, ask, toast, problemPlace, state } from '../parts.js'

const gb = mb => `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0)} GB`
export const memory = (mb, changed) => {
    const top = get().app.memory
    const most = Math.max(2048, Math.floor((top - 1536) / 512) * 512)
    const out = h('output', {}, gb(mb))
    const input = h('input', { type: 'range', class: 'range', id: 'memory', min: 1024, max: most, step: 512, onchange: () => changed(Number(input.value)) })
    const paint = () => { out.textContent = gb(Number(input.value)); input.style.setProperty('--at', `${(input.value - 1024) / (most - 1024) * 100}%`) }
    input.value = mb; paint()
    input.addEventListener('input', paint)
    return { input, value: () => Number(input.value), set: next => { input.value = next; paint() },
        node: h('div', { class: 'field' }, h('div', { class: 'range-top' }, h('label', { for: 'memory', class: 'label' }, 'Memory for the game'), out), input) }
}

export default ({ part }) => {
    const { settings, app, account } = get()
    const problem = problemPlace()
    const set = async patch => { if (await attempt('settings', patch)) toast('Saved') }
    const looks = [['dark', 'Dark', 'moon'], ['light', 'Light', 'sun'], ['system', 'System', 'device-desktop']]
    const slider = memory(settings.memory, value => set({ memory: value }))
    const accountPlate = h('section', { class: 'plate', id: 'account' }, h('header', {}, h('h2', {}, 'Account')),
        h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Player name'), h('dd', {}, account.name)), h('div', {}, h('dt', {}, 'Minecraft: Java Edition'), h('dd', {}, account.offline ? state('wait', 'Owned, offline now') : state('ok', 'Owned')))),
        h('footer', {}, button('Sign out', { icon: 'logout', onclick: async () => { if (await ask({ title: 'Sign out?', text: 'Your instances and worlds stay on this computer.', yes: 'Sign out' })) attempt('signOut') } })))
    const page = h('div', { class: 'in' }, h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Settings'), h('p', {}, 'They count for all instances. Memory can also be set for a single one.'))),
        problem,
        h('div', { class: 'two' },
            h('div', { class: 'stack' },
                h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Game')), h('div', { class: 'body' }, slider.node,
                    h('p', { class: 'hint' }, `This computer has ${gb(Math.round(app.memory / 1024) * 1024)}. 4 GB is enough for the plain game, large sets of mods want more.`),
                    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: settings.hide, onchange: event => set({ hide: event.target.checked }) }), 'Minimise the launcher while the game runs'))),
                h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Java')), h('div', { class: 'body' },
                    h('p', { class: 'hint' }, settings.java ? 'Every version of Minecraft now runs with this Java. If a game does not start, go back to the automatic one.' : 'Automatic: the launcher downloads the Java that Mojang names for each version. Nothing has to be installed.'),
                    settings.java && h('span', { class: 'path' }, settings.java),
                    h('div', { class: 'row' }, button(settings.java ? 'Choose another one' : 'Use my own Java', { onclick: () => attempt('pickJava').then(x => x && toast('Saved')) }), settings.java && button('Back to automatic', { onclick: () => set({ java: null }) })))),
                h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Game folder')), h('div', { class: 'body' }, h('span', { class: 'path' }, app.folder),
                    h('p', { class: 'hint' }, 'Versions, worlds and mods are here. If you choose another folder, the launcher starts empty there and your files stay in the old one.'),
                    h('div', { class: 'row' }, button('Open folder', { icon: 'folder', onclick: () => attempt('openFolder') }), button('Choose another folder', { onclick: () => attempt('pickFolder').then(x => x && toast('Saved')) }))))),
            h('div', { class: 'stack' },
                h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Look')), h('div', { class: 'body' }, h('div', { class: 'seg', style: { 'justify-self': 'start', 'flex-wrap': 'wrap' } }, looks.map(([to, word, sign]) => h('button', { type: 'button', 'aria-pressed': String(settings.look === to), 'data-key': `look-${to}`, onclick: () => attempt('settings', { look: to }) }, icon(sign), word))))),
                accountPlate,
                h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'About')), h('div', { class: 'body' }, h('p', {}, `Radhey Launcher ${app.version}`),
                    h('p', { class: 'fine' }, 'NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.'),
                    h('div', { class: 'row' }, button('Licences', { onclick: () => attempt('openLicences') })))))))
    if (part === 'account') requestAnimationFrame(() => accountPlate.scrollIntoView({ block: 'center' }))
    return { node: page, stop: problem.stop }
}
