import { h, icon, button, size } from './dom.js'
import { get, where, go, watch, onProgress, onSite, onTrouble, start, call, who, onWho, askWho } from './store.js'
import { brand, blocks, PHASES, attempt, dialog, report, toast } from './parts.js'
import signIn from './screens/signin.js'
import home from './screens/home.js'
import instances from './screens/instances.js'
import instance from './screens/instance.js'
import mods from './screens/mods.js'
import settings from './screens/settings.js'
import account from './screens/account.js'
import packs from './screens/packs.js'
import { joined } from './screens/servers.js'
import hosting from './screens/hosting.js'
import create from './screens/create.js'
import host from './screens/host.js'
import skins from './screens/skins.js'
import cloud from './screens/cloud.js'
import importer from './screens/import.js'
import { panel, billing } from './screens/site.js'
import { openSearch } from './search.js'

const PAGES = { home, instances, instance, mods, packs, skins, hosting, create, host, cloud, import: importer, panel, billing, settings, account }
const UNDER = { instance: 'instances', create: 'hosting', host: 'hosting', cloud: 'hosting', import: 'hosting' }
const MENU = [
    ['Minecraft', [['home', 'Play', 'home'], ['instances', 'Instances', 'stack-2'], ['mods', 'Mods', 'puzzle'], ['packs', 'Modpacks', 'package'], ['skins', 'Skins', 'shirt']]],
    ['Radhey Host', [['hosting', 'Hosting', 'server-2'], ['panel', 'Panel', 'gauge'], ['billing', 'Billing', 'receipt']]],
    ['Launcher', [['settings', 'Settings', 'adjustments']]],
]
const LOOKS = [['light', 'Light look', 'sun'], ['dark', 'Dark look', 'moon'], ['system', 'Look of the system', 'device-desktop']]

const system = matchMedia('(prefers-color-scheme: light)')
const look = () => {
    const chosen = get().settings.look
    const next = chosen === 'system' ? (system.matches ? 'light' : 'dark') : chosen
    const changed = document.documentElement.dataset.theme !== next
    document.documentElement.dataset.theme = next
    if (changed) call('windowColours', next)
    return changed
}
system.addEventListener('change', () => draw())

const face = account => h('span', { class: 'head-pic', 'aria-hidden': 'true' },
    account?.skin && ['8 8', '40 8'].map(at => { const [x, y] = at.split(' '); return h('i', { style: { 'background-image': `url("${account.skin}")`, 'background-position': `${x / 56 * 100}% ${y / 8 * 100 / 7}%` } }) }))

let page = null
let gone = () => {}
let shown = ''
// Only the panel and billing have a sign-in here. The one of Microsoft comes up when somebody wants to play, and not before
const side = active => { const { account } = get(), member = who(); return h('nav', { class: 'side', 'aria-label': 'Main menu' }, brand(),
    MENU.map(([title, links]) => h('div', { class: 'group' }, h('h2', {}, title), links.map(([to, word, sign]) => h('button', { type: 'button', class: 'link', 'data-key': `menu-${to}`, 'aria-current': active === to && 'page', onclick: () => go(to) }, icon(sign), word)))),
    account ? h('button', { type: 'button', class: 'me', 'data-key': 'me', 'aria-label': `Account ${account.name}`, onclick: () => go('settings', { part: 'account' }) }, face(account),
        h('span', {}, h('b', {}, account.name), h('small', {}, account.offline ? 'Offline' : 'Signed in')))
        : h('button', { type: 'button', class: 'me', 'data-key': 'me', 'aria-current': active === 'account' && 'page', onclick: () => go('account') }, h('span', { class: 'head-pic none-pic' }, icon(member ? 'cloud' : 'login')), h('span', {}, h('b', {}, member?.name ?? 'Sign in'), h('small', {}, member ? 'Radhey Host' : 'Panel and Billing')))) }
const bar = () => h('header', { class: 'bar' }, h('button', { type: 'button', class: 'find', 'data-key': 'find', onclick: openSearch }, icon('search'), h('span', {}, 'Search servers, pages, actions'), h('kbd', {}, 'Ctrl K')),
    h('div', { class: 'seg small', role: 'group', 'aria-label': 'Look' }, LOOKS.map(([to, word, sign]) => h('button', { type: 'button', 'aria-label': word, title: word, 'aria-pressed': String(get().settings.look === to), 'data-key': `bar-${to}`, onclick: () => attempt('settings', { look: to }) }, icon(sign)))))
const back = key => key && document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true })
const draw = () => {
    const changed = look()
    const state = get()
    let { name } = where()
    if (state.account && name === 'signin') return go('home')
    // A page that keeps itself up to date stays where it is, with everything that was typed into it. Only what is around it changes
    if (page?.same && !changed && shown === JSON.stringify(where()) && document.querySelector('.app')) {
        const app = document.querySelector('.app'), focus = app.querySelector('.view').contains(document.activeElement) ? null : document.activeElement?.getAttribute('data-key')
        app.querySelector('.side').replaceWith(side(UNDER[name] ?? name)); app.querySelector('.bar').replaceWith(bar())
        app.querySelector('.job')?.remove(); if (state.job) app.append(strip(state.job)); document.body.className = state.job ? 'has-job' : ''
        page.same()
        return back(focus)
    }
    gone()
    if (name === 'signin') { shown = 'signin'; page = signIn(); document.body.className = ''; document.body.querySelector('.app,.gate')?.remove(); document.body.prepend(page.node); gone = page.stop ?? (() => {}); return }
    const key = JSON.stringify(where())
    const old = document.querySelector('.view')
    const top = key === shown && old ? old.scrollTop : 0
    // The place of the keyboard survives when the same page is drawn again
    const focus = key === shown ? document.activeElement?.getAttribute('data-key') : null
    if (key !== shown) report(null)
    page = PAGES[name](where())
    // A page may take something out of its address, like the way that was only meant once
    shown = JSON.stringify(where())
    const view = h('main', { class: page.fill ? 'view fill' : 'view', tabindex: -1 }, page.node)
    const app = h('div', { class: 'app' }, side(UNDER[name] ?? name), bar(), view, name !== 'home' && state.job && strip(state.job))
    document.body.className = name !== 'home' && state.job ? 'has-job' : ''
    document.body.querySelector('.app,.gate')?.remove()
    document.body.prepend(app)
    view.scrollTop = top
    back(focus)
    gone = page.stop ?? (() => {})
}

let stopStrip = () => {}
const strip = job => {
    stopStrip()
    const bar = blocks()
    const text = h('p')
    const one = get().instances.find(x => x.id === job.instance)
    const set = now => { if (!now) return; bar.set(now); text.replaceChildren(h('b', {}, now.name ?? one?.name ?? 'Download'), ' ', h('span', {}, `${PHASES[now.phase]}${now.total ? `, ${size(now.done)} of ${size(now.total)}` : ''}`)) }
    set(job)
    stopStrip = onProgress(set)
    return h('div', { class: 'job' }, text, bar, button('Cancel', { onclick: () => attempt('cancel') }))
}

/* The sign-in with Google goes on in the browser. As long as it does, the launcher says so over every page */
let waiting = null
const google = () => {
    const name = get().google
    if (!name) { const old = waiting; waiting = null; return old?.close() }
    if (waiting) return
    waiting = dialog(close => h('div', {}, h('div', { class: 'body' }, h('h2', {}, 'Finish in your browser'), h('p', { class: 'hint' }, `The sign-in page of Google is open there. When you are done, ${name === 'panel' ? 'the panel' : 'billing'} opens here by itself.`), h('p', { class: 'row hint', role: 'status' }, icon('refresh', 'spin'), 'Waiting for Google')),
        h('footer', {}, button('Cancel', { onclick: close }))))
    waiting.addEventListener('close', () => { if (waiting) { waiting = null; call('cancelGoogle').catch(() => {}) } })
}

document.body.append(h('div', { class: 'grip' }))
await start()
watch(draw); watch(google)
onTrouble(report)
onWho(() => { const old = document.querySelector('.side'); if (!old) return; const focus = old.contains(document.activeElement) ? document.activeElement.getAttribute('data-key') : null, { name } = where(); old.replaceWith(side(UNDER[name] ?? name)); back(focus) })
onSite(now => {
    // In or out in the page of the panel itself, with a password for example
    if (now.name === 'panel' && now.own && !now.loading && !now.failed && now.path.startsWith('/auth/') === !!who()) askWho()
    if (now.search) openSearch()
    if (now.joined) { joined(); askWho(); toast('Your panel is connected'); if (['panel', 'hosting'].includes(where().name)) go('hosting', { tab: 'mine' }) }
})
addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'k' && document.querySelector('.app')) { event.preventDefault(); openSearch() } })
draw(); askWho()
for (const name of ['online', 'offline']) addEventListener(name, () => { call('look').catch(() => {}) })
