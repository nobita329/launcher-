/* A new server on this computer, step by step. Everything has a sensible answer already, so for a plain server it is enough to
   agree to the EULA. What was chosen stays when somebody looks at another page in between. */
import { h, icon, button, number } from '../dom.js'
import { get, call, go, onProgress, servers, freshServers } from '../store.js'
import { attempt, blocks, notice, problemPlace, PHASES, tile, toast, versionOf } from '../parts.js'
import { checkField, choiceField, gameFields, numberField, reachFields, selectField, textField, TYPES } from '../fields.js'
import { eulaBox, gb, startServer } from '../local.js'
import { memory } from './settings.js'

const usual = () => ({ step: 0, seen: 0, from: { kind: 'new' }, about: '', kind: 'paper', version: null, name: '', memory: null, port: null, jvm: '', restart: true, keepInventory: false, jar: null, picked: null, going: null,
    settings: { motd: '', 'max-players': 10, gamemode: 'survival', difficulty: 'normal', hardcore: false, pvp: true, 'level-seed': '', 'level-type': 'minecraft:normal', 'generate-structures': true, 'allow-nether': true, 'enable-command-block': false, 'spawn-protection': 0, 'view-distance': 10, 'simulation-distance': 8, 'white-list': false } })
let model = usual(), kinds = null, offer = null
const lists = new Map()

const WAYS = [['new', 'A new server', 'Fresh world, any software'], ['save', 'My single player world', 'Play it with friends. The server gets a copy, your world stays as it is'], ['pack', 'A modpack', 'From Modrinth, with everything on the server'], ['instance', 'Like one of my instances', 'Same version, and the mods that work on a server'], ['world-zip', 'A world from a zip file', 'For example a map you downloaded'], ['server', 'A server I have already', 'From a folder, or from another host'], ['backup', 'A backup of this launcher', 'A file from Backups']]
const older = (a, b) => { const [x, y] = [a, b].map(v => (v.match(/\d+/g) ?? []).map(Number)); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false }
const kindOf = id => kinds?.find(x => x.id === id)
const isPack = () => model.from.kind === 'pack'
const steps = () => ['Start', !isPack() && 'Software', 'About', !kindOf(model.kind)?.proxy && 'World', 'Power', 'Check'].filter(Boolean)
const missing = () => { const { from } = model; return from.kind === 'instance' ? !from.id && 'Choose an instance.' : from.kind === 'pack' ? !from.project && 'Choose a modpack.' : from.kind !== 'new' && !from.token && 'Choose what the server is made from.' }

/* ---- the steps ---- */
const pickRow = (picture, title, text, on, run) => h('button', { type: 'button', class: 'pick', 'aria-pressed': String(on), onclick: run }, picture, h('span', {}, h('b', {}, title), h('small', {}, text)), on && icon('check'))
const chosen = (from, more) => { model.from = from; Object.assign(model, more) }

const STEPS = {
    Start: paint => {
        const { from, picked } = model, more = h('div', { class: 'stack more' })
        const file = (what, word) => more.append(h('div', { class: 'row' }, button(word, { icon: what === 'server' ? 'folder' : 'file-import', onclick: async () => {
            const got = await attempt('host:pick', what)
            if (!got) return
            const found = got.found
            chosen({ kind: from.kind, token: got.token }, { picked: { name: got.name, found }, name: model.name || (found?.title ?? found?.name ?? got.name.replace(/\.zip$/i, '')).slice(0, 40), ...found?.kind && { kind: found.kind }, ...found?.version && { version: found.version } })
            paint()
        } }), what === 'server' && button('From another host', { icon: 'cloud', title: 'Over SFTP', onclick: () => go('import') }), picked && h('span', { class: 'state', 'data-state': 'ok' }, picked.name)), picked?.found?.version && h('p', { class: 'hint' }, `It says it is ${picked.found.kind ? `${kindOf(picked.found.kind)?.name ?? ''} ` : 'from Minecraft '}${picked.found.version}.`))
        const show = (list, row, none) => more.append(list.length ? h('div', { class: 'picks tall' }, list.map(row)) : h('p', { class: 'hint' }, none))
        if (from.kind === 'save') {
            const list = lists.get('saves')
            if (list) show(list, x => pickRow(h('span', { class: 'tile' }, icon('world')), x.name, [x.from, x.version && `Minecraft ${x.version}`, x.mode, x.hardcore && 'hardcore'].filter(Boolean).join(', '), from.token === x.token, () => { chosen({ kind: 'save', token: x.token }, { name: x.name.slice(0, 40), picked: { name: x.name, found: x }, ...x.version && { version: x.version }, settings: { ...model.settings, ...x.mode && { gamemode: x.mode }, hardcore: x.hardcore } }); paint() }), 'The launcher found no single player world on this computer.')
            else { more.append(h('p', { class: 'hint' }, 'Looking for your worlds')); call('host:saves').then(x => { lists.set('saves', x); if (model.from.kind === 'save') paint() }, () => { lists.set('saves', []); paint() }) }
        } else if (from.kind === 'instance') show(get().instances, x => pickRow(tile(x.id, 72), x.name, versionOf(x), from.id === x.id, () => { chosen({ kind: 'instance', id: x.id }, { name: `${x.name} server`.slice(0, 40), kind: x.loader ? 'fabric' : 'paper', version: x.version }); paint() }), 'You have no instance yet.')
        else if (from.kind === 'pack') {
            const field = h('input', { class: 'input', type: 'search', placeholder: 'Search modpacks on Modrinth', 'aria-label': 'Search modpacks', value: lists.get('words') ?? '', spellcheck: 'false' }), place = h('div', { class: 'picks tall' })
            let timer, turn = 0
            const draw = packs => place.replaceChildren(...packs.map(x => pickRow(h('span', { class: 'tile' }, x.icon ? h('img', { src: x.icon, alt: '', onerror: event => event.target.replaceWith(icon('package')) }) : icon('package')), x.title, `${x.text.slice(0, 90)}  ·  ${number(x.downloads)} downloads`, from.project === x.id, () => { chosen({ kind: 'pack', project: x.id }, { name: x.title.slice(0, 40), kind: 'fabric', picked: { name: x.title } }); paint() })))
            const find = async () => { const mine = ++turn; lists.set('words', field.value); try { const { packs } = await call('findPacks', field.value.trim(), 0); if (mine === turn) { lists.set('packs', packs); draw(packs) } } catch (error) { if (mine === turn) place.replaceChildren(notice(error)) } }
            field.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 350) })
            more.append(h('div', { class: 'search' }, icon('search'), field), place)
            if (lists.has('packs')) draw(lists.get('packs')); else find()
        } else if (from.kind !== 'new') file(from.kind, { 'world-zip': 'Choose the zip file', server: 'Choose the folder of the server', backup: 'Choose the backup' }[from.kind])
        return [choiceField('way', from.kind, WAYS, to => { chosen({ kind: to }, { picked: null }); if (to === 'pack') model.kind = 'fabric'; paint(); document.querySelector('.more')?.scrollIntoView({ block: 'nearest' }) }), more, h('p', { class: 'hint' }, 'The server runs on this PC and is online while the PC is on. For one that never sleeps, ', h('button', { type: 'button', class: 'plain', onclick: () => go('hosting', { tab: 'plans' }) }, 'see the cloud plans'), '.')]
    },
    Software: paint => {
        if (!kinds) return [h('p', { class: 'hint' }, 'Loading the list')]
        const { from, picked } = model, own = kinds.filter(x => !x.proxy && (from.kind !== 'instance' || !get().instances.find(y => y.id === from.id)?.loader || x.join === 'fabric' || x.id === 'fabric')), proxies = from.kind === 'new' ? kinds.filter(x => x.proxy) : []
        const card = x => [x.id, x.name, x.text], choose = to => { model.kind = to; if (kindOf(to).proxy !== kindOf('paper').proxy || !lists.get(to)?.some(x => x.id === model.version)) model.version = picked?.found?.version ?? null; paint() }
        const place = h('div', { class: 'stack' }), list = lists.get(model.kind), world = picked?.found?.version
        if (model.kind === 'custom') place.append(h('div', { class: 'row' }, button(model.jar ? 'Choose another file' : 'Choose the .jar file', { icon: 'file-import', onclick: async () => { const got = await attempt('host:pick', 'jar'); if (got) { model.jar = got; paint() } } }), model.jar && h('span', { class: 'state', 'data-state': 'ok' }, model.jar.name)), textField('Minecraft version of this file', model.version ?? '', x => { model.version = x.trim() || null }, { placeholder: '1.21.11', maxlength: 20 }), h('p', { class: 'hint' }, 'For Spigot, BungeeCord and everything else that may not be downloaded for you. Only use files from their own website.'))
        else if (!list) { place.append(h('p', { class: 'hint' }, 'Asking which versions there are')); const kind = model.kind; call('host:versions', kind).then(x => { lists.set(kind, x); if (model.kind === kind) paint() }, error => { place.replaceChildren(notice(error, { action: button('Try again', { icon: 'refresh', onclick: paint }) })) }) }
        else {
            const all = lists.get('tests') || (model.version && !list.find(x => x.id === model.version)?.stable), some = list.filter(x => all || x.stable), shown = some.length ? some : list
            if (!list.some(x => x.id === model.version)) model.version = (world && list.find(x => !older(x.id, world)) && shown.findLast(x => !older(x.id, world))?.id) || shown[0]?.id || null
            place.append(selectField(kindOf(model.kind).proxy ? 'Version' : 'Minecraft version', model.version, shown.map((x, i) => [x.id, `${x.id}${x.stable ? '' : ', test version'}${i ? '' : ', newest'}`]), x => { model.version = x; paint() }), checkField('Show test versions too', all, x => { lists.set('tests', x); paint() }))
            if (world && model.version && older(model.version, world)) place.append(notice({ title: `This world was last opened with ${world}`, text: 'An older server cannot read it. Choose the same version or a newer one.' }, { kind: 'warn' }))
        }
        return [choiceField('kind', model.kind, own.map(card), choose), proxies.length && h('details', { open: !!kindOf(model.kind).proxy }, h('summary', {}, 'For networks of several servers'), choiceField('kind', model.kind, proxies.map(card), choose)), place]
    },
    About: () => {
        const { settings } = model, set = (key, value) => { settings[key] = value }
        return [textField('Name', model.name, x => { model.name = x }, { maxlength: 40, placeholder: 'Friends SMP', hint: 'Only you see it in the launcher.' }), textField('Description', model.about, x => { model.about = x }, { maxlength: 300, placeholder: 'What this server is for' }),
            !kindOf(model.kind)?.proxy && [textField('Text in the server list', settings.motd, x => set('motd', x), { lines: 2, maxlength: 200, placeholder: 'A Minecraft Server', hint: 'Two lines at most. § codes for colours work.' }), numberField('Players at most', settings['max-players'], x => set('max-players', x), { from: 1, to: 1000 }),
                h('fieldset', { class: 'field' }, h('span', { class: 'label' }, 'Who may join'), choiceField('who', settings['white-list'] ? 'some' : 'all', [['all', 'Everybody with the address', 'Fine at home.'], ['some', 'Only players on my list', 'You add them under Players.']], x => { set('white-list', x === 'some') }))]]
    },
    World: () => {
        const { settings } = model, set = (key, value) => { settings[key] = value }, fresh = ['new', 'instance', 'pack'].includes(model.from.kind)
        return [fresh && h('div', { class: 'pair' }, textField('Seed', settings['level-seed'], x => set('level-seed', x), { maxlength: 100, placeholder: 'Empty: a random one' }), selectField('Type of world', settings['level-type'], TYPES, x => set('level-type', x))),
            !fresh && h('p', { class: 'hint' }, 'The world comes along. These settings decide how it is played.'), ...gameFields(settings, set), checkField('Keep the inventory after a death', model.keepInventory, x => { model.keepInventory = x }), fresh && checkField('Villages, temples and other structures', settings['generate-structures'], x => set('generate-structures', x)), h('details', {}, h('summary', {}, 'Distances and spawn protection'), h('div', { class: 'stack' }, ...reachFields(settings, set)))]
    },
    Power: paint => {
        if (!offer) return [h('p', { class: 'hint' }, 'Looking at this PC')]
        const light = h('span'), check = async port => { light.replaceChildren(h('span', { class: 'state', 'data-state': 'wait' }, 'Checking')); const good = await call('host:portFree', port).catch(() => false); if (port === model.port) light.replaceChildren(h('span', { class: 'state', 'data-state': good ? 'ok' : 'bad' }, good ? 'Free' : 'In use')) }
        const slider = memory(model.memory, x => { model.memory = x; tell() }, 'Memory for the server', offer.most), word = h('p', { class: 'hint' }), tell = () => { word.textContent = `This PC has ${gb(Math.round(offer.total / 1024) * 1024)}, ${(offer.free / 1024).toFixed(1)} GB of it are free right now. ${model.memory > offer.good ? 'That leaves little for Windows and for the game on the same PC.' : `${gb(offer.good)} is a good amount when you play on the same PC.`}` }
        slider.input.addEventListener('input', () => { model.memory = slider.value(); tell() }); tell(); check(model.port)
        return [slider.node, word, h('div', { class: 'pair' }, numberField('Port', model.port, x => { model.port = x; check(x) }, { from: 1024, to: 65535, hint: 'The door friends come in through. 25565 is the usual one.' }), h('div', { class: 'field' }, h('span', { class: 'label' }, 'This port is'), light)),
            checkField('Start again after a crash', model.restart, x => { model.restart = x }, 'Three times in ten minutes at most'), h('details', {}, h('summary', {}, 'Java options'), textField('Options', model.jvm, x => { model.jvm = x }, { placeholder: '-XX:+UseZGC', maxlength: 1000, hint: 'Only if you know them. Java itself is downloaded in the right version.' })), offer.disk < 3e9 && notice({ title: 'Little space on the disk', text: `Only ${(offer.disk / 1e9).toFixed(1)} GB are free. A world grows while it is explored.` }, { kind: 'warn' })]
    },
    Check: () => {
        const kind = kindOf(model.kind), { settings } = model, fact = (word, value) => value && h('div', {}, h('dt', {}, word), h('dd', {}, value))
        const { box, node } = eulaBox()
        const make = async start => {
            if (!kind?.proxy && !box.checked) { toast('Tick the box to agree to the EULA', 'bad'); return box.focus() }
            model.going = { began: Date.now(), start }
            const done = attempt('host:create', { name: model.name.trim() || 'My server', about: model.about, kind: model.kind, version: isPack() ? undefined : model.version, memory: model.memory, port: model.port, jvm: model.jvm, restart: model.restart, eula: box.checked, keepInventory: model.keepInventory, settings: { ...settings, motd: settings.motd || model.name.trim() || 'My server' }, jar: model.jar?.token, from: model.from })
            draw()
            const made = await done
            if (!made) { model.going = null; return draw() }
            // without it the page of the new server can say that the server is gone, and nothing starts
            await freshServers()
            model = usual(); offer = null
            toast('Your server is ready'); go('host', { id: made.id, tab: start ? 'console' : 'overview' })
            if (start) { const one = servers().servers.find(x => x.id === made.id); if (one) startServer(one) }
        }
        const ways = [button('Only create', { onclick: () => make(false) }), button('Create and start', { icon: 'player-play', kind: 'btn-main', 'data-key': 'make', onclick: () => make(true) })]
        return Object.assign([h('dl', { class: 'facts line' }, fact('Name', model.name.trim() || 'My server'), fact('Made from', { new: 'A new world', save: `A copy of ${model.picked?.name}`, pack: model.picked?.name, instance: get().instances.find(x => x.id === model.from.id)?.name }[model.from.kind] ?? model.picked?.name), fact('Software', isPack() ? 'Fabric, in the version of the modpack' : `${kind?.name} ${model.version ?? ''}`), !kind?.proxy && fact('Players at most', String(settings['max-players'])), fact('Memory', gb(model.memory)), fact('Address on this PC', model.port === 25565 ? '127.0.0.1' : `127.0.0.1:${model.port}`), fact('Price', 'Free')),
            !kind?.proxy && node], { ways })
    },
}

/* ---- while it is being made ---- */
const going = () => {
    const chain = [isPack() && 'pack', 'java', 'server', ['neoforge', 'forge'].includes(model.kind) && 'install', !['new', 'pack'].includes(model.from.kind) && 'world', model.from.kind === 'instance' && model.kind === 'fabric' && 'mods'].filter(Boolean), list = h('ol', { class: 'stages' }), bar = blocks(), text = h('span')
    let last = -1
    const set = job => {
        if (!job?.server) return
        const at = chain.indexOf(job.phase); if (at > last) last = at
        list.replaceChildren(...chain.map((x, i) => h('li', { 'data-now': i < last ? 'done' : i === last ? 'now' : 'next' }, icon(i < last ? 'check' : i === last ? 'refresh' : 'clock', i === last ? 'spin' : ''), PHASES[x])))
        bar.set(job); text.textContent = job.total ? `${Math.floor(job.done / job.total * 100)}%  ·  ${(job.done / 1e6).toFixed(0)} of ${(job.total / 1e6).toFixed(0)} MB${job.speed ? `  ·  ${(job.speed / 1e6).toFixed(1)} MB per second` : ''}` : ''
    }
    set(get().job ?? { server: '-', phase: 'check' })
    const off = onProgress(set)
    return { set: () => set(get().job), stop: off, node: h('section', { class: 'plate' }, h('header', {}, h('h2', {}, `Making ${model.name.trim() || 'your server'}`)), h('div', { class: 'body' }, list, bar, h('div', { class: 'row' }, text)), h('footer', {}, button('Cancel', { onclick: () => attempt('cancel') }))) }
}

let draw = () => {}
export default route => {
    if (route.fresh) { delete route.fresh; if (!model.going) { model = usual(); offer = null; lists.delete('saves') } if (route.from) { model.from = route.from; model.picked = route.title ? { name: route.title, found: { version: route.version, kind: route.kind } } : null; model.name = (route.title ?? '').slice(0, 40); model.version = route.version ?? null; if (route.kind) model.kind = route.kind; else if (route.from.kind === 'pack') model.kind = 'fabric'; delete route.from } }
    const problem = problemPlace(), place = h('div'), rail = h('ol', { class: 'steps' })
    let part = null, alive = true
    draw = () => {
        if (!alive) return
        part?.stop?.(); part = null
        const all = steps(), at = Math.min(model.step, all.length - 1), name = all[at]
        rail.hidden = !!model.going
        if (model.going) { part = going(); return place.replaceChildren(part.node) }
        model.seen = Math.max(model.seen, at)
        rail.replaceChildren(...all.map((x, i) => h('li', {}, h('button', { type: 'button', 'aria-current': i === at && 'step', disabled: i > model.seen, onclick: () => { model.step = i; draw() } }, h('span', {}, String(i + 1)), x))))
        const next = () => { const why = name === 'Start' ? missing() : name === 'Software' && (!model.version || (model.kind === 'custom' && !model.jar)) ? (model.kind === 'custom' ? 'Choose the file and write its version.' : 'Choose a version first.') : null; if (why) return toast(why, 'bad'); model.step = at + 1; draw(); place.querySelector('h2')?.scrollIntoView({ block: 'nearest' }) }
        const quick = name === 'Start' && model.from.kind === 'new' && kinds && offer && lists.has('paper')
        // the keyboard stays where it was when only the step was drawn again
        const held = place.contains(document.activeElement) && document.activeElement, key = held && (held.type === 'radio' ? `[name="${held.name}"][value="${held.value}"]` : held.type === 'search' ? '[type=search]' : null), inside = STEPS[name](draw)
        place.replaceChildren(h('form', { class: 'plate', onsubmit: event => { event.preventDefault(); if (name !== 'Check') next() } }, h('header', {}, h('h2', {}, { Start: 'What is the server made from?', Software: 'Which software?', About: 'How is it called?', World: 'How is it played?', Power: 'What may it use of this PC?', Check: 'Everything right?' }[name])), h('div', { class: 'body' }, inside),
            name !== 'Check' ? h('footer', {}, at > 0 && button('Back', { icon: 'chevron-left', kind: 'btn-quiet', onclick: () => { model.step = at - 1; draw() } }), quick && button('Use the recommended settings', { icon: 'bolt', onclick: () => { model.version ??= lists.get('paper').find(x => x.stable)?.id ?? lists.get('paper')[0]?.id; model.step = model.seen = steps().length - 1; draw() } }), h('button', { class: 'btn btn-main' }, 'Next')) : h('footer', {}, button('Back', { icon: 'chevron-left', kind: 'btn-quiet', onclick: () => { model.step = at - 1; draw() } }), inside.ways)))
        if (key) place.querySelector(key)?.focus({ preventScroll: true })
    }
    draw()
    const ready = () => { if (alive && !model.going && ['Start', 'Software', 'Power'].includes(steps()[model.step])) draw() }
    if (!kinds) call('host:kinds').then(x => { kinds = x; ready() })
    if (!lists.has('paper')) call('host:versions', 'paper').then(x => { lists.set('paper', x); ready() }).catch(() => {})
    if (!offer) call('host:offer').then(x => { offer = x; model.memory ??= x.good; model.port ??= x.port; ready() }, () => {})
    return { same: () => part?.set?.(), stop: () => { alive = false; part?.stop?.(); problem.stop() }, node: h('div', { class: 'in narrow' }, h('button', { type: 'button', class: 'back', onclick: () => go('hosting') }, icon('chevron-left'), 'Hosting'), h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Create server'), h('p', {}, 'Free, on this PC.'))), problem, rail, place) }
}
