import { h, icon, button, size } from './dom.js'
import { get, where, go, watch, onProgress, onTrouble, start, call } from './store.js'
import { brand, blocks, PHASES, attempt, report } from './parts.js'
import signIn from './screens/signin.js'
import home from './screens/home.js'
import instances from './screens/instances.js'
import instance from './screens/instance.js'
import mods from './screens/mods.js'
import settings from './screens/settings.js'

const PAGES = { home, instances, instance, mods, settings }
const MENU = [['home', 'Play', 'home'], ['instances', 'Instances', 'stack-2'], ['mods', 'Mods', 'puzzle'], ['settings', 'Settings', 'adjustments']]

const system = matchMedia('(prefers-color-scheme: light)')
const look = () => {
    const chosen = get().settings.look
    const next = chosen === 'system' ? (system.matches ? 'light' : 'dark') : chosen
    const changed = document.documentElement.dataset.theme !== next
    document.documentElement.dataset.theme = next
    if (changed) call('windowColours', next)
}
system.addEventListener('change', () => draw())

const face = account => h('span', { class: 'head-pic', 'aria-hidden': 'true' },
    account.skin && ['8 8', '40 8'].map(at => { const [x, y] = at.split(' '); return h('i', { style: { 'background-image': `url("${account.skin}")`, 'background-position': `${x / 56 * 100}% ${y / 8 * 100 / 7}%` } }) }))

let page = null
let gone = () => {}
let shown = ''
const draw = () => {
    look()
    const state = get()
    const { name } = where()
    gone()
    if (!state.account) { shown = 'signin'; page = signIn(); document.body.className = ''; document.body.querySelector('.app,.gate')?.remove(); document.body.prepend(page.node); gone = page.stop ?? (() => {}); return }
    const key = JSON.stringify(where())
    const old = document.querySelector('.view')
    const top = key === shown && old ? old.scrollTop : 0
    // The place of the keyboard survives when the same page is drawn again
    const focus = key === shown ? document.activeElement?.getAttribute('data-key') : null
    if (key !== shown) report(null)
    shown = key
    page = PAGES[name](where())
    const view = h('main', { class: 'view', tabindex: -1 }, page.node)
    const active = name === 'instance' ? 'instances' : name
    const app = h('div', { class: 'app' },
        h('nav', { class: 'side', 'aria-label': 'Main menu' }, brand(),
            MENU.map(([to, word, sign]) => h('button', { type: 'button', class: 'link', 'data-key': `menu-${to}`, 'aria-current': active === to && 'page', onclick: () => go(to) }, icon(sign), word)),
            h('button', { type: 'button', class: 'me', 'data-key': 'me', 'aria-label': `Account ${state.account.name}`, onclick: () => go('settings', { part: 'account' }) }, face(state.account),
                h('span', {}, h('b', {}, state.account.name), h('small', {}, state.account.offline ? 'Offline' : 'Signed in')))),
        view, name !== 'home' && state.job && strip(state.job))
    document.body.className = name !== 'home' && state.job ? 'has-job' : ''
    document.body.querySelector('.app,.gate')?.remove()
    document.body.prepend(app)
    view.scrollTop = top
    if (focus) document.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true })
    gone = page.stop ?? (() => {})
}

let stopStrip = () => {}
const strip = job => {
    stopStrip()
    const bar = blocks()
    const text = h('p')
    const one = get().instances.find(x => x.id === job.instance)
    const set = now => { if (!now) return; bar.set(now); text.replaceChildren(h('b', {}, one?.name ?? 'Download'), ' ', h('span', {}, `${PHASES[now.phase]}${now.total ? `, ${size(now.done)} of ${size(now.total)}` : ''}`)) }
    set(job)
    stopStrip = onProgress(set)
    return h('div', { class: 'job' }, text, bar, button('Cancel', { onclick: () => attempt('cancel') }))
}

document.body.append(h('div', { class: 'grip' }))
await start()
watch(draw)
onTrouble(report)
draw()
for (const name of ['online', 'offline']) addEventListener(name, () => { call('look').catch(() => {}) })
