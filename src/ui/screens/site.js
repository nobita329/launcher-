/* The panel and the website inside the launcher. The page itself is drawn by the main process on top of the place that is left
   free here, so it has to step aside while a window or a menu of the launcher is open. */
import { h, icon, button } from '../dom.js'
import { call, where, onSite } from '../store.js'
import { notice, problemPlace } from '../parts.js'

export const BILLING = [['/dashboard', 'Overview', 'home'], ['/services', 'Services', 'server-2'], ['/invoices', 'Invoices', 'receipt'], ['/tickets', 'Support', 'ticket'], ['/minecraft', 'Plans', 'shopping-cart'], ['/tools', 'Tools', 'tool'], ['/guides', 'Guides', 'book']]
const HOSTS = { panel: 'dash.radheyhost.in', billing: 'radheyhost.in' }
const seen = {}
let leaving = null

const site = name => () => {
    const problem = problemPlace()
    const route = where()
    clearTimeout(leaving)
    if (route.way) { call('siteGo', name, route.way).catch(() => {}); delete route.way }
    const act = what => () => call('siteAct', name, what).catch(() => {})
    const small = (word, sign, what) => h('button', { type: 'button', class: 'x', 'aria-label': word, title: word, 'data-key': `site-${what}`, onclick: act(what) }, icon(sign))
    const back = small('Back', 'chevron-left', 'back'), forward = small('Forward', 'chevron-right', 'forward'), again = small('Load again', 'refresh', 'reload')
    const host = h('b'), way = h('span'), place = h('div', { class: 'site-place' })
    const links = name === 'billing' ? BILLING.map(([to, word, sign]) => h('button', { type: 'button', class: 'way', 'data-way': to, 'data-key': `way-${to}`, onclick: () => call('siteGo', name, to).catch(() => {}) }, icon(sign), word)) : []
    const set = now => {
        seen[name] = now
        back.disabled = !now.back; forward.disabled = !now.forward
        host.textContent = now.host; way.textContent = now.path === '/' ? '' : now.path
        again.firstChild.setAttribute('class', now.loading ? 'spin' : '')
        for (const x of links) x.toggleAttribute('aria-current', now.own && (now.path === x.dataset.way || now.path.startsWith(`${x.dataset.way}/`)))
        place.replaceChildren(...now.failed ? [h('div', { class: 'site-none' }, notice({ title: `${now.host} cannot be reached`, text: 'Check your connection and try again.', detail: now.failed }, { action: button('Try again', { icon: 'refresh', onclick: act('reload') }) }))] : [])
    }
    set(seen[name] ?? { host: HOSTS[name], path: '/', loading: true, own: true })
    let last = ''
    const put = () => {
        if (!place.isConnected) return
        const { x, y, width, height } = place.getBoundingClientRect(), covered = !!document.querySelector('dialog[open],.menu')
        const next = covered || width < 50 || height < 50 ? null : { x, y, width, height }
        const key = JSON.stringify(next)
        if (key === last) return
        last = key
        call('sitePlace', next && name, next).then(now => { if (now && place.isConnected) set(now) }).catch(() => {})
    }
    const size = new ResizeObserver(put); size.observe(place)
    const covers = new MutationObserver(put); covers.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    const quiet = onSite(now => { if (now.name === name) set(now) })
    return { fill: true, stop: () => {
        size.disconnect(); covers.disconnect(); quiet(); problem.stop()
        // The same page is often drawn again at once. Only when really another one follows, the picture goes away
        clearTimeout(leaving); leaving = setTimeout(() => call('sitePlace', null).catch(() => {}))
    }, node: h('div', { class: 'site' },
        h('div', { class: 'site-bar' }, back, forward, again, small('Start page', 'home', 'home'), h('div', { class: 'site-at' }, icon('cloud'), host, way), small('Open in the browser', 'external-link', 'browser')),
        links.length > 0 && h('nav', { class: 'ways', 'aria-label': 'Pages' }, links), problem, place) }
}
export const panel = site('panel')
export const billing = site('billing')
