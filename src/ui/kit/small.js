/* The smaller add-ons: game rules, data packs, startup, versions, activity and names on the internet. */
import { h, icon, button } from '../dom.js'
import { call, get, go, servers } from '../store.js'
import { ask, attempt, notice, state, toast } from '../parts.js'
import { choiceField, textField } from '../fields.js'
import { chip, copy, door, find, gb, isOn, versionLine } from '../local.js'
import { shelf } from '../shelf.js'
import { clock, facts, nothing, offHint, plate, waiting } from '../plates.js'
import { RULE_GROUPS, ruleInfo, ruleLabel } from '../addons/worlds/rules.js'
import { memory } from '../screens/settings.js'

/* ---- game rules ---- */
export const rules = id => {
    const list = h('div', { class: 'stack' }), hint = h('div'), search = h('input', { class: 'input', type: 'search', placeholder: 'Search game rules', 'aria-label': 'Search game rules', spellcheck: 'false', oninput: () => draw() })
    let alive = true, all = null, before = ''
    const set = async (x, value) => { if (await attempt('kit:setRule', id, x.name, value)) { x.value = String(value); x.waits = find(id)?.state !== 'running'; toast(x.waits ? 'Set with the next start' : 'Set'); return true } return false }
    const row = x => {
        const input = x.kind === 'bool' ? h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': ruleLabel(x.name), 'aria-checked': String(x.value === 'true'), onclick: async event => { const at = event.currentTarget, next = at.getAttribute('aria-checked') !== 'true'; at.setAttribute('aria-checked', String(next)); if (!await set(x, next)) at.setAttribute('aria-checked', String(!next)) } })
            : h('input', { class: 'input', type: 'number', step: 1, value: x.value, 'aria-label': ruleLabel(x.name), disabled: x.kind === 'text', onchange: async event => { const at = event.target; if (!/^-?\d{1,10}$/.test(at.value) || !await set(x, at.value)) at.value = x.value } })
        return h('div', { class: 'setting', 'data-kind': x.kind }, h('div', {}, h('b', {}, ruleLabel(x.name)), h('p', {}, ruleInfo(x.name).help), h('small', { class: 'from' }, [x.name, x.waits && 'set with the next start'].filter(Boolean).join('  ·  '))), input)
    }
    const draw = () => {
        const words = search.value.trim().toLowerCase(), some = (all ?? []).filter(x => `${x.name} ${ruleLabel(x.name)} ${ruleInfo(x.name).help}`.toLowerCase().includes(words))
        list.replaceChildren(...!all ? [waiting('Reading the world')] : !all.length ? [h('section', { class: 'plate' }, nothing('adjustments', 'There is no world yet', 'Start the server once. The world is made then, with its rules.'))] : some.length ? RULE_GROUPS.map(group => [group, some.filter(x => ruleInfo(x.name).group === group)]).filter(([, x]) => x.length).map(([group, x]) => plate(group, x.map(row))) : [h('section', { class: 'plate' }, h('div', { class: 'none' }, h('b', {}, 'No rule with these words')))])
    }
    const read = async () => { const found = await attempt('kit:rules', id); if (alive && found) { all = found; draw() } }
    const says = () => { const on = find(id)?.state === 'running'; hint.replaceChildren(h('p', { class: 'hint' }, on ? 'A change counts at once. What stands here is as of the last save of the world.' : 'The server is off. A change is made with its next start.')) }
    draw(); read(); says()
    return { node: h('div', { class: 'stack' }, h('div', { class: 'tools flat' }, h('div', { class: 'search' }, icon('search'), search), button('Read again', { icon: 'refresh', onclick: async () => { if (find(id)?.state === 'running') await attempt('kit:refresh', id); read() } })), hint, list), stop: () => { alive = false }, set: () => { const key = find(id)?.state; if (before && key !== before) { says(); if (['running', 'offline'].includes(key)) read() } before = key } }
}

/* ---- data packs ---- */
const keptPacks = { tab: 'installed', words: '' }
export const packs = id => {
    const one = find(id), hint = h('div')
    const own = shelf({ kept: keptPacks, word: 'data pack', file: 'A .zip file you have already', locked: () => isOn(find(id)), about: `Minecraft ${one.version}`, none: `Modrinth has no data pack for Minecraft ${one.version} with these words.`,
        calls: { list: ['kit:listPacks', id], find: (text, from) => call('kit:findPacks', id, text, from), add: ['kit:addPack', id], turn: ['kit:turnPack', id], remove: ['kit:removePack', id], bring: ['kit:bringPack', id] } })
    let before = String(isOn(one))
    const set = () => { const now = find(id); hint.replaceChildren(offHint(now, undefined, 'above') || ''); if (before !== String(isOn(now))) { before = String(isOn(now)); own.again() } }
    set()
    return { set, stop: own.stop, node: h('div', {}, hint, own.node, h('p', { class: 'hint under' }, 'They belong to the world in use. Packs that make new land only change parts nobody has visited yet.')) }
}

/* ---- startup ---- */
const STARTS = [
    ['', 'Usual', 'G1 with short pauses. Right for almost everybody.'],
    ['-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:+AlwaysPreTouch -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1HeapWastePercent=5 -XX:G1MixedGCCountTarget=4 -XX:InitiatingHeapOccupancyPercent=15 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5 -XX:SurvivorRatio=32 -XX:+PerfDisableSharedMem -XX:MaxTenuringThreshold=1', 'Aikar\'s flags', 'Made for busy servers with 6 GB and more. Takes all its memory at once.'],
    ['-XX:+UseZGC', 'ZGC', 'Hardly any pauses, but needs more memory and four cores or more. Java 21 and newer.'],
    ['-XX:+UseSerialGC', 'Small', 'Least memory and work. For one or two players on a weak PC.'],
]
export const start = id => {
    const node = h('div', { class: 'two' })
    let alive = true, before = ''
    const read = async () => {
        const [found, line] = await Promise.all([attempt('host:settings', id), call('kit:startLine', id).catch(() => null)]), one = find(id)
        if (!alive || !found || !one) return
        const on = isOn(one), wish = { jvm: found.jvm, memory: one.memory }, slider = memory(one.memory, x => { wish.memory = x }, 'Memory for the server', servers().advice.most), own = textField('Java options', found.jvm, x => { wish.jvm = x }, { lines: 4, maxlength: 2000, hint: 'Options that load other programs are refused.' }), area = own.querySelector('textarea'), known = STARTS.find(([x]) => x === found.jvm.trim())
        node.replaceChildren(h('form', { class: 'plate', onsubmit: async event => { event.preventDefault(); if (await attempt('host:change', id, { jvm: wish.jvm.trim(), ...wish.memory !== one.memory && { memory: wish.memory } })) { toast(on ? 'Saved, for the next start' : 'Saved'); read() } } }, h('header', {}, h('h2', {}, 'How it starts')), h('div', { class: 'body' }, slider.node, choiceField('jvm', known ? known[0] : 'own', [...STARTS, ...known ? [] : [['own', 'Your own', 'The options below.']]], x => { if (x !== 'own') area.value = wish.jvm = x }), own), h('footer', {}, h('button', { class: 'btn btn-main' }, 'Save'))),
            plate('The start command', h('div', { class: 'body' }, line ? h('span', { class: 'path long' }, line.replaceAll(' -', '\n-')) : h('p', { class: 'hint' }, 'It is not installed completely yet.'), h('p', { class: 'hint' }, 'The launcher puts it together and runs it in the folder of the server. "java" is the one this version needs.')), line && h('footer', {}, button('Copy', { icon: 'copy', onclick: () => copy(line, 'Command copied') }))))
    }
    read()
    return { node, stop: () => { alive = false }, set: () => { const key = String(isOn(find(id))); if (before && key !== before) read(); before = key } }
}

/* ---- versions ---- */
const FAMILY = ['vanilla', 'paper', 'purpur']
export const software = id => {
    const node = h('div', { class: 'stack' }), one = find(id), wish = { kind: one.kind, version: one.version }, lists = new Map()
    let alive = true, kinds = null, before = '', tests = false
    const draw = () => {
        const now = find(id), on = isOn(now), list = lists.get(wish.kind), can = kinds?.filter(x => x.id === now.kind || (FAMILY.includes(now.kind) && ['paper', 'purpur'].includes(x.id))) ?? []
        const shown = list?.filter(x => tests || x.stable || x.id === wish.version), same = wish.kind === now.kind && wish.version === now.version
        node.replaceChildren(...[offHint(now), h('div', { class: 'two' },
            h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Change to')), h('div', { class: 'body' }, can.length > 1 && choiceField('software', wish.kind, can.map(x => [x.id, x.name, x.text]), x => { wish.kind = x; draw() }),
                !shown ? h('p', { class: 'hint' }, 'Asking which versions there are') : h('div', { class: 'versions', role: 'radiogroup', 'aria-label': 'Version' }, shown.slice(0, 60).map(x => h('button', { type: 'button', role: 'radio', 'aria-checked': String(x.id === wish.version), class: 'version', onclick: () => { wish.version = x.id; draw() } }, x.id, x.id === now.version && h('small', {}, 'now')))),
                h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: tests, onchange: event => { tests = event.target.checked; draw() } }), 'Show test versions too')),
            h('footer', {}, button(same ? 'Install the newest build' : 'Install', { icon: 'download', kind: 'btn-main', disabled: on || !!get().job || !shown?.some(x => x.id === wish.version), onclick: async () => { const word = kinds.find(x => x.id === wish.kind).name; if (await ask({ title: same ? 'Install the newest build?' : `Change to ${word} ${wish.version}?`, text: 'The launcher makes a backup first. Worlds cannot go back to an older version, and plugins have to fit the new one.', yes: 'Install' }) && await attempt('host:reinstall', id, { ...wish })) { toast('Installed'); draw() } } }))),
            h('div', { class: 'stack' }, plate('Now', facts([['Software', versionLine(now)], now.build && ['Build', String(now.build)], ['Memory', gb(now.memory)]])), plate('Good to know', h('div', { class: 'body' }, h('p', { class: 'hint' }, FAMILY.includes(now.kind) ? 'Vanilla, Paper and Purpur share their worlds, so you can go from one to the other. Paper and Purpur take plugins.' : `${now.software} keeps its worlds and mods in its own way, so only the version can change here.`), h('p', { class: 'hint' }, 'For any other software make a new server and bring the world along.')), h('footer', {}, button('New server', { icon: 'plus', onclick: () => go('create', { fresh: true }) })))))].filter(Boolean))
        if (!list) { const { kind } = wish; call('host:versions', kind).then(x => { lists.set(kind, x); if (alive && wish.kind === kind) { if (!x.some(y => y.id === wish.version)) wish.version = x.find(y => y.stable)?.id ?? x[0]?.id; draw() } }, error => alive && node.querySelector('.body')?.append(notice(error, { action: button('Try again', { icon: 'refresh', onclick: draw }) }))) }
    }
    draw(); call('host:kinds').then(x => { kinds = x; if (alive) draw() }).catch(() => {})
    return { node, stop: () => { alive = false }, set: () => { const key = `${isOn(find(id))}${!!get().job}`; if (before && key !== before) draw(); before = key } }
}

/* ---- activity ---- */
const SIGNS = { start: ['player-play', 'Server'], stop: ['player-stop', 'Server'], crash: ['alert-triangle', 'Server'], join: ['login', 'Players'], leave: ['logout', 'Players'], player: ['users', 'Players'], command: ['terminal-2', 'Commands'], settings: ['adjustments', 'Changes'], software: ['refresh', 'Changes'], backup: ['archive', 'Changes'], world: ['world', 'Changes'], 'add-on': ['puzzle', 'Changes'], file: ['file-text', 'Changes'] }
export const activity = id => {
    const node = h('div', {}), list = h('div', { class: 'stack' })
    let alive = true, all = [], now = 'All', most = 100
    const draw = () => {
        const some = all.filter(x => now === 'All' || SIGNS[x.what]?.[1] === now), days = new Map()
        for (const x of some.slice(0, most)) { const key = new Date(x.time).toDateString(); days.set(key, [...days.get(key) ?? [], x]) }
        list.replaceChildren(...some.length ? [...days].map(([key, x]) => plate(key === new Date().toDateString() ? 'Today' : new Date(key).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), x.map(y => h('div', { class: `list-row${y.what === 'crash' ? ' bad' : ''}` }, icon(SIGNS[y.what]?.[0] ?? 'activity'), h('span', { class: 'grow' }, y.text), h('small', {}, clock(y.time)))))) : [h('section', { class: 'plate' }, nothing('activity', 'Nothing yet', 'What you change here and what the server does appears in this list.'))], some.length > most ? h('div', { class: 'more' }, button('Show more', { onclick: () => { most += 200; draw() } })) : '')
    }
    const read = async () => { const found = await call('kit:activity', id).catch(() => null); if (alive && found && found.length !== all.length + 0 || !all.length) { all = found ?? []; if (alive) draw() } }
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Show' }, ['All', 'Server', 'Players', 'Commands', 'Changes'].map(x => h('button', { type: 'button', 'aria-pressed': String(x === now), onclick: event => { now = x; seg.querySelectorAll('button').forEach(y => y.setAttribute('aria-pressed', String(y === event.currentTarget))); draw() } }, x)))
    node.append(h('div', { class: 'tools' }, seg), list, h('p', { class: 'hint under' }, 'The last 600 lines, only on this PC.')); read()
    const timer = setInterval(read, 5000)
    return { node, stop: () => { alive = false; clearInterval(timer) } }
}

/* ---- names on the internet. `place` is { host, port } of the server, or null when nobody knows it, `port` then still says which one it listens on ---- */
let asked = ''
export const names = (place, port = 25565) => {
    const field = h('input', { class: 'input', value: asked, placeholder: 'play.example.com', 'aria-label': 'Your name', maxlength: 253, spellcheck: 'false', autocomplete: 'off', oninput: () => { asked = field.value; wish() } }), out = h('div', { class: 'stack' }), records = h('div')
    const wish = () => {
        const all = asked.trim().toLowerCase().split('.').filter(Boolean), sub = all.length > 2 ? all.slice(0, -2).join('.') : '@', plain = place && /^\d{1,3}(\.\d{1,3}){3}$/.test(place.host)
        const rows = place ? [plain ? ['A', sub, place.host] : ['CNAME', sub, place.host], place.port !== 25565 && ['SRV', `_minecraft._tcp${sub === '@' ? '' : `.${sub}`}`, `0 5 ${place.port} ${plain ? all.join('.') || 'play.example.com' : place.host}`]].filter(Boolean) : [['A', sub, 'your public IP address'], port !== 25565 && ['SRV', `_minecraft._tcp${sub === '@' ? '' : `.${sub}`}`, `0 5 ${port} ${all.join('.') || 'play.example.com'}`]].filter(Boolean)
        records.replaceChildren(h('div', { class: 'table' }, h('table', { class: 'records' }, h('thead', {}, h('tr', {}, ['Type', 'Name', 'Value'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(x => h('tr', {}, h('td', {}, x[0]), h('td', {}, h('code', {}, x[1])), h('td', {}, place ? chip(x[2], 'Copy') : x[2])))))))
    }
    const check = async event => {
        event.preventDefault(); out.replaceChildren(h('p', { class: 'hint' }, 'Asking'))
        const x = await attempt('kit:dns', field.value)
        if (!x) return out.replaceChildren()
        const some = [...x.a.map(y => ['A', y]), ...x.aaaa.map(y => ['AAAA', y]), ...x.cname.map(y => ['CNAME', y]), ...x.srv.map(y => ['SRV', door(y.name, y.port)])], right = place && (x.a.includes(place.host) || x.cname.some(y => y.toLowerCase() === place.host.toLowerCase()) || x.srv.some(y => y.name.toLowerCase() === place.host.toLowerCase() && y.port === place.port))
        out.replaceChildren(!some.length ? notice({ title: `${x.name} leads nowhere yet`, text: 'New records take from a few minutes to a day.' }, { kind: 'warn' }) : h('dl', { class: 'facts line' }, some.map(([y, z]) => h('div', {}, h('dt', {}, y), h('dd', {}, z))), h('div', {}, h('dt', {}, 'Minecraft'), h('dd', {}, x.online ? state('ok', `Answers, ${x.online.players} of ${x.online.most} online`) : state('off', 'No server answers there'))), place && h('div', {}, h('dt', {}, 'Leads to this server'), h('dd', {}, right ? state('ok', 'Yes') : state('wait', 'Not that this could be seen')))))
    }
    wish()
    return h('div', { class: 'two' }, plate('Check a name', h('div', { class: 'body' }, h('form', { class: 'row', onsubmit: check }, h('span', { class: 'grow' }, field), h('button', { class: 'btn btn-main' }, 'Check')), out)),
        plate('Records for your domain', h('div', { class: 'body' }, h('p', {}, 'Set these where you bought the domain. The first says which machine it is. With another port than 25565 an SRV record says it, so nobody has to type it.')), records, h('div', { class: 'body' }, h('p', { class: 'hint' }, place ? 'If your domain is at Cloudflare, switch the orange cloud off for these: Minecraft does not go through it.' : 'A server on this PC also needs the port forwarding in your router, under Network. Many home connections get a new address every day; then a name does not help for long.'))))
}
export const dns = id => ({ node: h('div', { class: 'stack' }, names(null, find(id).port), h('p', { class: 'hint' }, `This server has port ${find(id).port}${find(id).port === 25565 ? ', the usual one, so no SRV record is needed' : ''}. At Radhey Host the address is public and stays the same.`)) })
