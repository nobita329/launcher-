import { h, icon, button } from '../dom.js'
import { get, go, call, askWho } from '../store.js'
import { attempt, ask, toast, problemPlace, state } from '../parts.js'

const gb = mb => `${(mb / 1024).toFixed(mb % 1024 ? 1 : 0)} GB`
export const memory = (mb, changed, word = 'Memory for the game', limit) => {
    const top = get().app.memory
    const most = Math.max(2048, limit ?? Math.floor((top - 1536) / 512) * 512)
    const out = h('output', {}, gb(mb))
    const input = h('input', { type: 'range', class: 'range', id: 'memory', min: 1024, max: most, step: 512, onchange: () => changed(Number(input.value)) })
    const paint = () => { out.textContent = gb(Number(input.value)); input.style.setProperty('--at', `${(input.value - 1024) / (most - 1024) * 100}%`) }
    input.value = mb; paint()
    input.addEventListener('input', paint)
    return { input, value: () => Number(input.value), set: next => { input.value = next; paint() },
        node: h('div', { class: 'field' }, h('div', { class: 'range-top' }, h('label', { for: 'memory', class: 'label' }, word), out), input) }
}

export default ({ part }) => {
    const { settings, app, account } = get()
    const problem = problemPlace()
    const set = async patch => { if (await attempt('settings', patch)) toast('Saved') }
    const looks = [['dark', 'Dark', 'moon'], ['light', 'Light', 'sun'], ['system', 'System', 'device-desktop']]
    const slider = memory(settings.memory, value => set({ memory: value }))
    // Only for somebody who plays with an account already
    const accountPlate = account && h('section', { class: 'plate', id: 'account' }, h('header', {}, h('h2', {}, 'Minecraft account')),
        h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Player name'), h('dd', {}, account.name)), h('div', {}, h('dt', {}, 'Minecraft: Java Edition'), h('dd', {}, account.offline ? state('wait', 'Owned, offline now') : state('ok', 'Owned')))),
        h('footer', {}, button('Sign out', { icon: 'logout', onclick: async () => { if (await ask({ title: 'Sign out?', text: 'Your instances and worlds stay on this computer.', yes: 'Sign out' })) attempt('signOut') } })))
    const hostFacts = h('dl', { class: 'facts' }), hostGo = h('span')
    const showHost = (sign, links = []) => { hostFacts.replaceChildren(h('div', {}, h('dt', {}, 'Panel'), h('dd', {}, sign)), ...links.map(x => h('div', {}, h('dt', {}, x.name), h('dd', {}, x.account)))) }
    showHost(state('wait', 'Asking')); hostGo.append(button('Open the panel', { icon: 'gauge', onclick: () => go('panel') }))
    call('panelAccount').then(x => showHost(state('ok', x.name), x.links), error => { showHost(state('off', error.code === 'PANEL_SIGN_IN' ? 'Not connected' : 'No answer')); if (error.code === 'PANEL_SIGN_IN') hostGo.replaceChildren(button('Connect', { icon: 'login', kind: 'btn-main', onclick: () => go('hosting', { tab: 'mine' }) })) })
    const hostPlate = h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Radhey Host')), hostFacts, h('div', { class: 'body' }, h('p', { class: 'hint' }, 'The launcher keeps the sign-in to the panel and to billing like a browser does, and never sees your password.'),
        h('div', { class: 'row' }, hostGo, button('Sign out of both', { icon: 'logout', onclick: async () => { if (await ask({ title: 'Sign out of the panel and billing?', text: 'Only in the launcher. Your browser stays signed in.', yes: 'Sign out' }) && await attempt('siteForget')) { toast('Signed out'); askWho(); go('settings') } } }))))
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
                accountPlate, hostPlate,
                h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'About')), h('div', { class: 'body' }, h('p', {}, `Radhey Launcher ${app.version}`),
                    h('p', { class: 'fine' }, 'NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.'),
                    h('div', { class: 'row' }, button('Licences', { onclick: () => attempt('openLicences') })))))))
    if (part === 'account' && accountPlate) requestAnimationFrame(() => accountPlate.scrollIntoView({ block: 'center' }))
    return { node: page, stop: problem.stop }
}
