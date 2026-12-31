/* Ctrl K, as in the panel: every page, instance, server and tool from one field. */
import { h, icon } from './dom.js'
import { get, call, go, servers } from './store.js'
import { attempt, dialog } from './parts.js'
import { joinServer, known } from './screens/servers.js'
import { newInstance } from './screens/new.js'
import { startServer, joinOwn, isOn } from './local.js'
import { cloudPages, fitting } from './kit/list.js'
import { openAddon } from './kit/index.js'

const site = way => () => go('billing', { way })
const PAGES = [
    ['Play', 'home', () => go('home')], ['Instances', 'stack-2', () => go('instances')], ['Mods', 'puzzle', () => go('mods')], ['Modpacks', 'package', () => go('packs')], ['Skins', 'shirt', () => go('skins')], ['Hosting', 'server-2', () => go('hosting')], ['My servers', 'server-2', () => go('hosting', { tab: 'mine' })], ['Servers of friends', 'users', () => go('hosting', { tab: 'friends' })], ['Panel', 'gauge', () => go('panel')], ['Billing', 'receipt', () => go('billing')], ['Settings', 'adjustments', () => go('settings')],
]
const WEBSITE = [
    ['Services', 'server-2', '/services'], ['Invoices', 'receipt', '/invoices'], ['Support tickets', 'ticket', '/tickets'], ['Open a ticket', 'ticket', '/tickets/create'], ['Contact and Discord', 'headset', '/contact'],
    ['Minecraft hosting plans', 'shopping-cart', '/minecraft'], ['VPS hosting plans', 'shopping-cart', '/vps'], ['Bot hosting plans', 'shopping-cart', '/bot'], ['Web hosting plans', 'shopping-cart', '/web'], ['Dedicated servers', 'shopping-cart', '/dedicated'], ['Hytale hosting', 'shopping-cart', '/hytale'], ['More games', 'device-gamepad-2', '/games'], ['Which hosting fits?', 'info-circle', '/compare'],
    ['RAM calculator', 'tool', '/tools/ram-calculator'], ['Start script', 'tool', '/tools/start-script'], ['Config checker', 'tool', '/tools/config-checker'], ['server.properties', 'tool', '/tools/server-properties'], ['MOTD maker', 'tool', '/tools/motd-maker'], ['Gradient text', 'tool', '/tools/gradient-text'], ['Server icon', 'tool', '/tools/server-icon'],
    ['Guides', 'book', '/guides'], ['Blog', 'file-text', '/blog'], ['Questions and answers', 'info-circle', '/faq'], ['Move your server', 'server-2', '/move'], ['Protection and uptime', 'info-circle', '/uptime'],
]
export const openSearch = () => {
    if (document.querySelector('dialog[open]')) return
    let saved = [], at = 0, shown = []
    const field = h('input', { class: 'input', type: 'text', placeholder: 'Search servers, pages, actions', 'aria-label': 'Search', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'found', autocomplete: 'off', spellcheck: 'false' })
    const list = h('div', { class: 'found', id: 'found', role: 'listbox' })
    const box = dialog(close => {
        const all = () => {
            const { instances, account, job, running, settings } = get()
            return [
                ...PAGES.map(([name, sign, run]) => ({ name, sign, run, kind: 'Page' })),
                ...instances.map(x => ({ name: `Play ${x.name}`, sign: 'player-play', kind: `Minecraft ${x.version}`, run: () => { if (account && !job && !running.includes(x.id)) attempt('play', x.id); go(account ? 'home' : 'signin', { instance: x.id }) } })),
                { name: 'New instance', sign: 'plus', kind: 'Action', run: () => newInstance() }, { name: 'Create a server', sign: 'plus', kind: 'Action', run: () => go('create', { fresh: true }) },
                ...(servers()?.servers ?? []).flatMap(x => [{ name: x.name, sign: 'adjustments', kind: 'On this PC', run: () => go('host', { id: x.id }) }, { name: `Console of ${x.name}`, sign: 'terminal-2', kind: 'On this PC', run: () => go('host', { id: x.id, tab: 'console' }) }, ...!isOn(x) ? [{ name: `Start ${x.name}`, sign: 'player-play', kind: 'On this PC', run: () => { go('host', { id: x.id }); startServer(x) } }] : [], ...!x.proxy ? [{ name: `Join ${x.name}`, sign: 'device-gamepad-2', kind: 'On this PC', run: () => joinOwn(x) }] : []]),
                ...known().flatMap(x => [{ name: x.name, sign: 'server-2', kind: 'Your server', run: () => go('cloud', { id: x.id }) }, ...x.game && x.address ? [{ name: `Join ${x.name}`, sign: 'device-gamepad-2', kind: 'Your server', run: () => joinServer(x) }] : []]),
                ...saved.map(x => ({ name: `Join ${x.name}`, sign: 'device-gamepad-2', kind: x.address, run: () => joinServer(x) })),
                // every add-on of every server, by its name in the panel
                ...(servers()?.servers ?? []).flatMap(x => fitting(x).filter(y => !y.page && y.tab !== 'console').map(y => ({ name: `${y.name} of ${x.name}`, sign: y.sign, kind: 'On this PC', run: () => openAddon(x.id, y) }))), { name: 'Importer', sign: 'file-import', kind: 'Copy a server over SFTP', run: () => go('import') },
                ...known().flatMap(x => cloudPages(x).filter(([title]) => title !== 'Your account').flatMap(([, all]) => all.map(y => ({ name: `${y.name} of ${x.name}`, sign: y.sign, kind: 'Your server', run: () => go('panel', { way: y.way }) })))),
                ...WEBSITE.map(([name, sign, way]) => ({ name, sign, kind: 'Radhey Host', run: site(way) })),
                ...[['dark', 'Dark look', 'moon'], ['light', 'Light look', 'sun'], ['system', 'Look of the system', 'device-desktop']].filter(([x]) => x !== settings.look).map(([look, name, sign]) => ({ name, sign, kind: 'Action', run: () => attempt('settings', { look }) })),
            ]
        }
        const paint = () => { [...list.children].forEach((x, i) => x.setAttribute('aria-selected', String(i === at))); list.children[at]?.scrollIntoView({ block: 'nearest' }); field.setAttribute('aria-activedescendant', `found-${at}`) }
        const draw = () => {
            const words = field.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
            shown = all().filter(x => words.every(w => `${x.name} ${x.kind}`.toLowerCase().includes(w))).slice(0, words.length ? 40 : 14)
            at = 0
            list.replaceChildren(...shown.length ? shown.map((x, i) => h('button', { type: 'button', class: 'found-one', role: 'option', id: `found-${i}`, tabindex: -1, onclick: () => { close(); x.run() }, onpointermove: () => { if (at !== i) { at = i; paint() } } }, icon(x.sign), h('span', {}, x.name), h('small', {}, x.kind))) : [h('p', { class: 'hint' }, 'Nothing has this name.')])
            paint()
        }
        field.addEventListener('input', draw)
        field.addEventListener('keydown', event => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
            if (step && shown.length) { event.preventDefault(); at = (at + step + shown.length) % shown.length; paint() }
            else if (event.key === 'Enter' && shown[at]) { event.preventDefault(); const { run } = shown[at]; close(); run() }
        })
        draw()
        call('servers').then(x => { saved = x; if (box.open) { const old = at; draw(); at = Math.min(old, shown.length - 1); paint() } }).catch(() => {})
        return h('div', {}, h('div', { class: 'search' }, icon('search'), field), list)
    })
    box.classList.add('palette')
    box.addEventListener('pointerdown', event => { if (event.target === box) box.close() })
    field.focus()
}
