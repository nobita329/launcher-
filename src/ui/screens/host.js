/* One server on this computer, with everything that belongs to it. The page stays while its numbers move. */
import { h, icon, button, iconButton, ago, size } from '../dom.js'
import { get, call, go, onLines, onServers, servers } from '../store.js'
import { ask, attempt, dialog, friends, menuAt, notice, problemPlace, state, tile, toast } from '../parts.js'
import { checkField, gameFields, numberField, reachFields, selectField, textField, TYPES } from '../fields.js'
import { chip, copy, deleteServer, door, find, friendsAddress, gb, isOn, lightOf, moreMenu, powerButtons, span, versionLine } from '../local.js'
import { graph } from '../graph.js'
import { serverSets } from '../sets.js'
import { shelf } from '../shelf.js'
import { askText, facts, offHint, plate, when } from '../plates.js'
import files from '../kit/files.js'
import { kitPart } from '../kit/index.js'
import { memory } from './settings.js'

/* what stays while somebody goes from tab to tab */
const kept = { minutes: 60, level: 'all', words: '', history: [], typed: '', shelf: { tab: 'installed', words: '' }, table: false }
const GRAPHS = [{ key: 'cpu', word: 'Processor', at: 1, text: x => `${Math.round(x)}%`, most: () => 100 }, { key: 'memory', word: 'Memory', at: 2, text: x => `${(x / 1024).toFixed(1)} GB`, most: one => one.memory * 1.25 }, { key: 'players', word: 'Players', at: 3, text: x => String(Math.round(x)), most: (one, list) => Math.max(4, ...list.map(x => x[3])) }, { key: 'tps', word: 'Ticks per second', at: 4, text: x => String(Math.round(x * 10) / 10), most: () => 20 }]

const PARTS = {
    overview: id => {
        const one = find(id), about = h('div'), quick = h('div', { class: 'row' }), drawn = GRAPHS.filter(x => !one.proxy || x.key !== 'tps').map(x => ({ ...x, ...graph(x) })), table = h('div', { class: 'table', hidden: true })
        let alive = true, speed = null, before = ''
        const set = () => {
            const now = find(id), on = now.state === 'running'
            about.replaceChildren(facts([['Address on this PC', chip(door('127.0.0.1', now.port))], friendsAddress(now) && ['In your home network', chip(friendsAddress(now))], ['Players', on ? `${now.players.length}${now.most ? ` of ${now.most}` : ''}` : 'Offline'], on && ['Running for', span(Date.now() - now.up)], on && speed && ['Speed', `${speed.tps} of 20 ticks${speed.mspt ? `, ${speed.mspt} ms each` : ''}`], ['Software', `${now.software} ${now.version}${now.build ? `, build ${now.build}` : ''}`], ['Memory', gb(now.memory)], ['On the disk', now.disk === null ? 'Counting' : size(now.disk)], ['Last started', when(now.played)]]))
            if (before === String(on)) return
            before = String(on)
            const say = (sign, word, command, done) => button(word, { icon: sign, disabled: !on, onclick: async () => { if (await attempt('host:command', id, command)) toast(done) } })
            if (!now.proxy) quick.replaceChildren(say('device-floppy', 'Save the world', 'save-all', 'The world is saved'), say('sun', 'Day', 'time set day', 'It is day'), say('moon', 'Night', 'time set night', 'It is night'), say('cloud', 'Clear weather', 'weather clear', 'The sky clears up'), button('Write to everybody', { icon: 'send', disabled: !on, onclick: async () => { const text = await askText({ title: 'Write to everybody', word: 'Message', yes: 'Send' }); if (text && await attempt('host:command', id, `say ${text}`)) toast('Sent') } }))
        }
        const paint = async () => {
            if (document.hidden) return
            const list = await call('host:graph', id, kept.minutes).catch(() => null), now = find(id)
            if (!alive || !list || !now) return
            for (const x of drawn) x.set(list, kept.minutes, x.most(now, list))
            table.hidden = !kept.table
            if (kept.table) table.replaceChildren(h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Time'), drawn.map(x => h('th', {}, x.word)))), h('tbody', {}, list.slice(-60).reverse().map(x => h('tr', {}, h('td', {}, new Date(x[0]).toLocaleString('en-GB')), drawn.map(y => h('td', {}, x[y.at] === null ? '' : y.text(x[y.at]))))))))
        }
        const measure = async () => { if (find(id)?.state === 'running' && !document.hidden) { speed = await call('host:speed', id).catch(() => null); if (alive && find(id)) set() } else speed = null }
        const spans = h('div', { class: 'seg small', role: 'group', 'aria-label': 'Time' }, [[5, '5 min'], [15, '15 min'], [60, '1 hour'], [1440, '24 hours'], [10080, '7 days']].map(([to, word]) => h('button', { type: 'button', 'aria-pressed': String(kept.minutes === to), onclick: event => { kept.minutes = to; spans.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === event.currentTarget))); paint() } }, word)))
        set(); paint(); measure(); if (one.disk === null) call('host:measure', id).catch(() => {})
        const clocks = [setInterval(paint, 5000), setInterval(measure, 15000)]
        return { set, stop: () => { alive = false; clocks.forEach(clearInterval) }, node: h('div', { class: 'two' }, h('div', { class: 'stack' }, h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Load'), spans, h('button', { type: 'button', class: 'x', title: 'As a table', 'aria-label': 'As a table', 'aria-pressed': String(kept.table), onclick: event => { kept.table = !kept.table; event.currentTarget.setAttribute('aria-pressed', String(kept.table)); paint() } }, icon('file-text'))), h('div', { class: 'body graphs' }, drawn.map(x => x.node)), table)), h('div', { class: 'stack' }, h('section', { class: 'plate' }, about), !one.proxy && plate('Quick actions', h('div', { class: 'body' }, quick)))) }
    },

    console: id => {
        const list = h('div', { class: 'log text', tabindex: 0, role: 'log', 'aria-label': 'What the server writes' }), light = h('div'), fits = x => (kept.level === 'all' || x.dataset.level === 'bad' || (kept.level === 'warn' && x.dataset.level === 'warn')) && (!kept.words || x.textContent.toLowerCase().includes(kept.words.toLowerCase()))
        let last = 0, stuck = true, place = kept.history.length, was = ''
        const down = button('To the newest line', { icon: 'chevron-down', class: 'btn to-end', hidden: true, onclick: () => { stuck = true; list.scrollTop = list.scrollHeight; down.hidden = true } })
        const add = lines => { const fresh = lines.filter(x => x.n > last); if (!fresh.length) return; last = fresh.at(-1).n; list.querySelector('.empty')?.remove(); const some = fresh.map(x => { const one = h('p', { 'data-level': x.level }, x.text); one.hidden = !fits(one); return one }); list.append(...some); while (list.children.length > 2500) list.firstChild.remove(); if (stuck) list.scrollTop = list.scrollHeight; else down.hidden = false }
        const sift = () => { for (const x of list.children) x.hidden = !fits(x); if (stuck) list.scrollTop = list.scrollHeight }
        list.addEventListener('scroll', () => { stuck = list.scrollHeight - list.scrollTop - list.clientHeight < 24; if (stuck) down.hidden = true })
        const load = () => call('host:console', id).then(x => { last = 0; list.replaceChildren(); add(x); if (!x.length) list.append(h('p', { class: 'empty', 'data-level': 'note' }, 'What the server writes appears here.')) }).catch(() => {})
        const field = h('input', { class: 'input', value: kept.typed, placeholder: 'Type a command, for example: list', 'aria-label': 'Command', autocomplete: 'off', spellcheck: 'false', list: 'commands', 'data-key': 'command', oninput: () => { kept.typed = field.value } })
        const send = async event => { event.preventDefault(); const text = field.value.trim(); if (!text) return; if (await attempt('host:command', id, text)) { if (kept.history.at(-1) !== text) kept.history.push(text); place = kept.history.length; field.value = kept.typed = ''; stuck = true } }
        field.addEventListener('keydown', event => { const step = { ArrowUp: -1, ArrowDown: 1 }[event.key]; if (!step || !kept.history.length || (field.value && place === kept.history.length)) return; event.preventDefault(); place = Math.max(0, Math.min(kept.history.length, place + step)); field.value = kept.typed = kept.history[place] ?? '' })
        const known = find(id).proxy ? ['glist', 'send ', 'server ', 'velocity plugins', 'shutdown'] : ['list', 'say ', 'op ', 'deop ', 'kick ', 'ban ', 'pardon ', 'whitelist add ', 'whitelist list', 'gamemode creative ', 'gamemode survival ', 'tp ', 'give ', 'time set day', 'time set night', 'weather clear', 'difficulty normal', 'save-all', 'seed', 'stop', ...find(id).addons === 'plugins' ? ['plugins', 'tps', 'version'] : ['tick query']]
        const off = onLines(now => { if (now.id === id) add(now.lines) }), box = h('div', { class: 'con' })
        const set = () => { const now = find(id); field.disabled = go.disabled = !isOn(now); if (now.state !== was) { if (was && now.state === 'starting') load(); was = now.state; light.replaceChildren(now.problem ? notice(now.problem) : '') } }
        const go = h('button', { class: 'btn btn-main' }, icon('send'), 'Send')
        const levels = h('div', { class: 'seg small', role: 'group', 'aria-label': 'Lines' }, [['all', 'All'], ['warn', 'Warnings'], ['bad', 'Errors']].map(([to, word]) => h('button', { type: 'button', 'aria-pressed': String(kept.level === to), onclick: event => { kept.level = to; levels.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === event.currentTarget))); sift() } }, word)))
        const words = h('input', { class: 'input', type: 'search', placeholder: 'Search in the console', 'aria-label': 'Search in the console', value: kept.words, spellcheck: 'false', oninput: () => { kept.words = words.value.trim(); sift() } })
        box.append(h('div', { class: 'tools' }, levels, h('div', { class: 'search' }, icon('search'), words), iconButton('Copy all lines', 'copy', { onclick: () => copy([...list.children].filter(x => !x.hidden).map(x => x.textContent).join('\n'), 'Lines copied') }), iconButton('Clear the view', 'trash', { onclick: () => { list.replaceChildren() } }), iconButton('Folder with the logs', 'folder', { onclick: () => attempt('host:folder', id) }), iconButton('Large view', 'maximize', { onclick: () => { box.classList.toggle('full'); list.scrollTop = list.scrollHeight } })),
            h('div', { class: 'log-in' }, list, down), h('form', { class: 'row command', onsubmit: send }, field, h('datalist', { id: 'commands' }, known.map(x => h('option', { value: x }))), go))
        box.addEventListener('keydown', event => { if (event.key === 'Escape') box.classList.remove('full') })
        set(); load()
        return { set, stop: off, node: h('div', { class: 'stack' }, light, box) }
    },

    players: id => {
        const list = h('section', { class: 'plate' }), white = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-label': 'Only players on the list may join', onclick: async () => { const next = white.getAttribute('aria-checked') !== 'true'; if (await attempt('host:whitelist', id, next)) { toast(next ? 'Only players on the list may join' : 'Everybody with the address may join'); read() } } }), name = h('input', { class: 'input', placeholder: 'Name of a player', 'aria-label': 'Name of a player', maxlength: 17, spellcheck: 'false', autocomplete: 'off' })
        let alive = true, before = ''
        const act = (one, what, word, more) => async () => { if (await attempt('host:player', id, one.name, what, more)) { toast(word); read() } }
        const read = async () => {
            const found = await call('host:players', id).catch(() => null), now = find(id)
            if (!alive || !found || !now) return
            const on = now.state === 'running'
            white.setAttribute('aria-checked', String(found.whitelist)); add.disabled = !on
            list.replaceChildren(...found.players.length ? found.players.map(one => h('div', { class: 'list-row' }, icon('users'), h('button', { type: 'button', class: 'grow plain-row', title: 'Inventory, health and statistics', onclick: () => go('host', { id, tab: 'kit', part: 'player', who: one.name }) }, one.name, h('small', {}, [one.online ? `On the server for ${span(Date.now() - one.online)}` : one.last ? `Last seen ${when(one.last)}` : 'Not seen yet', one.time > 60000 && `played ${span(one.time)}`].filter(Boolean).join('  ·  '))),
                h('span', { class: 'row' }, one.op && h('span', { class: 'badge' }, 'Operator'), one.white && h('span', { class: 'badge' }, 'On the list'), one.banned && h('span', { class: 'badge bad' }, 'Banned'), one.online && state('ok', 'Online')),
                button('Details', { 'aria-label': `Details of ${one.name}`, onclick: () => go('host', { id, tab: 'kit', part: 'player', who: one.name }) }), iconButton(`Actions for ${one.name}`, 'dots', { disabled: !on, 'aria-haspopup': 'menu', onclick: event => menuAt(event.currentTarget, [
                    one.op ? ['lock', 'No operator any more', act(one, 'deop', `${one.name} is no operator any more`)] : ['star', 'Make operator', async () => { if (await ask({ title: `Make ${one.name} an operator?`, text: 'Operators may use every command: change the world, ban players and stop the server.', yes: 'Make operator' })) act(one, 'op', `${one.name} is an operator now`)() }],
                    one.online && ['send', 'Send a message', async () => { const text = await askText({ title: `Write to ${one.name}`, word: 'Message', yes: 'Send', most: 200 }); if (text) act(one, 'tell', 'Sent', text)() }],
                    one.online && ['device-gamepad-2', 'Creative mode', act(one, 'gamemode', `${one.name} plays in creative mode`, 'creative')], one.online && ['device-gamepad-2', 'Survival mode', act(one, 'gamemode', `${one.name} plays in survival mode`, 'survival')],
                    ...one.online ? found.players.filter(x => x.online && x.name !== one.name).slice(0, 4).map(x => ['player-track-next', `Take to ${x.name}`, act(one, 'to', `${one.name} is with ${x.name}`, x.name)]) : [],
                    one.white ? ['x', 'Take off the list', act(one, 'unwhite', `${one.name} is off the list`)] : ['plus', 'Put on the list', act(one, 'white', `${one.name} is on the list`)],
                    one.online && ['logout', 'Kick', async () => { const why = await askText({ title: `Kick ${one.name}`, word: 'Reason, if you want to give one', yes: 'Kick' }); if (why !== null) act(one, 'kick', `${one.name} was sent off`, why)() }, { bad: true }],
                    one.banned ? ['check', 'Unban', act(one, 'unban', `${one.name} may come back`)] : ['alert-triangle', 'Ban', async () => { const why = await askText({ title: `Ban ${one.name}`, word: 'Reason, if you want to give one', yes: 'Ban' }); if (why !== null) act(one, 'ban', `${one.name} is banned`, why)() }, { bad: true }],
                ]) }))) : [h('div', { class: 'none' }, friends('look'), h('b', {}, 'Nobody was here yet'), h('p', {}, 'Send your friends the address. Who joins appears here.'))])
        }
        const add = h('button', { class: 'btn' }, icon('plus'), 'Put on the list')
        read()
        return { set: () => { const now = find(id), key = `${now.state}${now.players}`; if (key !== before) { before = key; read() } }, stop: () => { alive = false }, node: h('div', { class: 'stack' }, h('section', { class: 'plate' }, h('div', { class: 'list-row' }, icon('lock'), h('span', { class: 'grow' }, 'Only players on my list may join', h('small', {}, 'The server lets in nobody else then, whatever address they know.')), white), h('form', { class: 'list-row', onsubmit: async event => { event.preventDefault(); const who = name.value.trim(); if (who && await attempt('host:player', id, who, 'white')) { name.value = ''; toast(`${who} is on the list`); read() } } }, name, add)), list) }
    },

    worlds: id => {
        const list = h('section', { class: 'plate' }), tools = h('div', { class: 'tools' }), live = h('div')
        let alive = true, before = ''
        const run = async (word, ...args) => { const found = await attempt(...args); if (found !== undefined) { if (word) toast(word); read() } return found }
        const fresh = async () => {
            const more = { seed: '', type: 'minecraft:normal' }, name = await askText({ title: 'New world', word: 'Name', value: 'new world', yes: 'Create', more: h('div', { class: 'stack' }, textField('Seed', '', x => { more.seed = x }, { placeholder: 'Empty: a random one', maxlength: 100 }), selectField('Type', more.type, TYPES, x => { more.type = x }), h('p', { class: 'hint' }, 'It is made at the next start. The world of now stays in the list.')) })
            if (name) run('The server makes it at the next start', 'host:world', id, 'new', name, more)
        }
        const fromGame = async () => {
            const saves = await attempt('host:saves')
            if (!saves) return
            dialog(close => h('div', {}, h('header', {}, h('h2', {}, 'A world of your own game'), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: close }, icon('x'))), h('div', { class: 'body' }, h('p', { class: 'hint' }, 'The server gets a copy. Your world stays as it is.'), saves.length ? h('div', { class: 'picks tall' }, saves.map(x => h('button', { type: 'button', class: 'pick', onclick: () => { close(); run(`${x.name} is on the server`, 'host:bringWorld', id, x.token) } }, h('span', { class: 'tile' }, icon('world')), h('span', {}, h('b', {}, x.name), h('small', {}, [x.from, x.version && `Minecraft ${x.version}`].filter(Boolean).join(', ')))))) : h('p', {}, 'There is no single player world on this computer.'))))
        }
        const fromFile = what => async () => { const got = await attempt('host:pick', what); if (got) run('The world is on the server', 'host:bringWorld', id, got.token, what === 'world-zip') }
        const read = async () => {
            const all = await call('host:worlds', id).catch(() => null), now = find(id)
            if (!alive || !all || !now) return
            const on = isOn(now), busy = on || !!get().job
            tools.replaceChildren(...[button('New world', { icon: 'plus', kind: 'btn-main', disabled: busy, onclick: fresh }), button('From my game', { icon: 'device-gamepad-2', disabled: busy, onclick: fromGame }), button('From a zip file', { icon: 'file-import', disabled: busy, onclick: fromFile('world-zip') }), button('From a folder', { icon: 'folder', disabled: busy, onclick: fromFile('world') }), button('From a link', { icon: 'download', disabled: busy, onclick: async () => { const link = await askText({ title: 'A world from a link', word: 'Link to a zip file', placeholder: 'https://', yes: 'Download', most: 2000, more: h('p', { class: 'hint' }, 'It has to lead right to the .zip file. The world of now stays in the list.') }); if (link) run('The world is on the server', 'kit:worldFrom', id, link) } }), button('World map', { icon: 'map', onclick: () => go('host', { id, tab: 'kit', part: 'map' }) }), offHint(now)].filter(Boolean))
            list.replaceChildren(...all.map(x => h('div', { class: 'list-row' }, icon('world'), h('span', { class: 'grow' }, x.title && x.title.toLowerCase() !== x.name.toLowerCase() ? `${x.title} (${x.name})` : x.name, h('small', {}, x.coming ? 'Made at the next start' : [x.version && `Minecraft ${x.version}`, x.mode, x.hardcore && 'hardcore', size(x.size), x.changed && when(x.changed)].filter(Boolean).join('  ·  '))),
                x.on ? state('ok', 'In use') : button('Use', { disabled: busy, 'aria-label': `Use ${x.name}`, onclick: () => run(`The next start uses ${x.name}`, 'host:world', id, 'use', x.name) }),
                iconButton(`More for ${x.name}`, 'dots', { disabled: x.coming, 'aria-haspopup': 'menu', onclick: event => menuAt(event.currentTarget, [
                    x.seed && ['copy', 'Copy the seed', () => copy(x.seed, 'Seed copied')], ['pencil', 'Rename', async () => { const name = await askText({ title: 'Rename the world', word: 'Name', value: x.name, yes: 'Rename' }); if (name && name !== x.name) run('Renamed', 'host:world', id, 'rename', x.name, name) }, { disabled: busy }], ['copy', 'Duplicate', () => run('Copied', 'host:world', id, 'copy', x.name), { disabled: busy }], ['download', 'Save as a zip file', async () => { if (await run(null, 'host:handWorld', id, x.name)) toast('Saved') }, { disabled: busy }],
                    ['refresh', 'Make the Nether new', async () => { if (await ask({ title: 'Make the Nether new?', text: 'Everything built there goes to the recycle bin. The rest of the world stays.', yes: 'Make it new', bad: true })) { const had = await run(null, 'host:world', id, 'nether', x.name); if (had !== undefined) toast(had ? 'The next start makes a new Nether' : 'There was no Nether yet') } }, { disabled: busy }], ['refresh', 'Make the End new', async () => { if (await ask({ title: 'Make the End new?', text: 'Everything built there goes to the recycle bin. The rest of the world stays.', yes: 'Make it new', bad: true })) { const had = await run(null, 'host:world', id, 'end', x.name); if (had !== undefined) toast(had ? 'The next start makes a new End' : 'There was no End yet') } }, { disabled: busy }],
                    ['trash', 'Delete', async () => { if (await ask({ title: `Delete the world ${x.name}?`, text: `It goes to the recycle bin of this computer.${x.on ? ' The next start makes a new one.' : ''}`, yes: 'Delete world', bad: true })) run('World deleted', 'host:world', id, 'delete', x.name) }, { bad: true, disabled: busy }],
                ]) }))))
            const border = h('input', { class: 'input', type: 'number', min: 16, max: 59999968, placeholder: '5000', 'aria-label': 'Blocks from side to side', disabled: now.state !== 'running' }), rule = (word, key, yes) => button(word, { disabled: now.state !== 'running', onclick: async () => { if (await attempt('host:rule', id, key, yes)) toast('Set') } })
            live.replaceChildren(plate('While it runs', h('div', { class: 'body' }, h('form', { class: 'row', onsubmit: async event => { event.preventDefault(); if (border.value && await attempt('host:command', id, `worldborder set ${Math.floor(Number(border.value))}`)) toast('The border is set') } }, h('span', { class: 'label' }, 'World border'), h('span', { style: { width: '9rem' } }, border), h('button', { class: 'btn', disabled: now.state !== 'running' }, 'Set')), h('div', { class: 'row' }, h('span', { class: 'label' }, 'Inventory after a death'), rule('Keep', 'keepInventory', true), rule('Drop', 'keepInventory', false)))))
        }
        read()
        return { set: () => { const now = find(id), key = `${now.state}${!!get().job}`; if (key !== before) { before = key; read() } }, stop: () => { alive = false }, node: h('div', {}, tools, h('div', { class: 'stack' }, list, live)) }
    },

    addons: id => {
        const one = find(id), word = one.addons === 'mods' ? 'mod' : 'plugin', hint = h('div')
        const own = shelf({ kept: kept.shelf, word, locked: () => isOn(find(id)), about: `${one.software} ${one.version}`, none: `There is no ${word} for ${one.software} ${one.version} with these words.`, news: ['host:addonNews', id], places: word === 'plugin' ? [['modrinth', 'Modrinth'], ['hangar', 'Hangar'], ...['paper', 'purpur'].includes(one.kind) ? [['spigot', 'SpigotMC']] : []] : null, sets: serverSets(one), addSet: list => attempt('host:addAddons', id, list),
            calls: { list: ['host:addons', id], find: (text, from, place) => call('host:findAddons', id, text, from, place), add: ['host:addAddon', id], turn: ['host:turnAddon', id], remove: ['host:removeAddon', id], bring: ['host:bringAddon', id] } })
        let before = String(isOn(one))
        const set = () => { const now = find(id); hint.replaceChildren(offHint(now, undefined, 'above') || ''); if (before !== String(isOn(now))) { before = String(isOn(now)); own.again() } }
        set()
        return { set, stop: own.stop, node: h('div', {}, hint, own.node, word === 'mod' && one.kind === 'fabric' && h('p', { class: 'hint', style: { 'margin-top': '.75rem' } }, 'Join gives your own game the mods it needs. For friends there is "Pack for friends" behind the three dots.')) }
    },

    files, kit: kitPart,

    backups: id => {
        const list = h('section', { class: 'plate' }), hint = h('div'), WHY = { manual: 'By hand', auto: 'By schedule', before: 'Before a change' }, now = button('Back up now', { icon: 'archive', kind: 'btn-main', onclick: async () => { if (await attempt('host:backup', id)) { toast('Backup made'); read() } } })
        let alive = true, before = ''
        const read = async () => {
            const all = await call('host:backups', id).catch(() => null), one = find(id)
            if (!alive || !all || !one) return
            now.disabled = !!get().job; hint.replaceChildren(offHint(one, 'Stop the server to go back to one.', 'above') || '')
            list.replaceChildren(...all.length ? all.map(x => h('div', { class: 'list-row' }, icon('archive'), h('span', { class: 'grow' }, when(x.time), h('small', {}, `${WHY[x.why]}  ·  ${size(x.size)}`)), button('Restore', { disabled: isOn(one) || !!get().job, 'aria-label': `Restore the backup of ${when(x.time)}`, onclick: async () => { if (await ask({ title: 'Go back to this backup?', text: `Worlds, plugins and settings become what they were on ${when(x.time)}. The launcher makes a backup of now first.`, yes: 'Restore' }) && await attempt('host:restore', id, x.file)) { toast('Restored'); read() } } }), iconButton(`Delete the backup of ${when(x.time)}`, 'trash', { onclick: async () => { if (await ask({ title: 'Delete this backup?', text: 'It goes to the recycle bin of this computer.', yes: 'Delete', bad: true }) && await attempt('host:dropBackup', id, x.file)) read() } })))
                : [h('div', { class: 'none' }, icon('archive'), h('b', {}, 'No backup yet'), h('p', {}, 'A backup has the worlds, plugins or mods, and all settings. It works while the server runs.'))])
        }
        read()
        return { set: () => { const key = `${find(id).state}${!!get().job}`; if (key !== before) { before = key; read() } }, stop: () => { alive = false }, node: h('div', {}, h('div', { class: 'tools' }, now, button('Open folder', { icon: 'folder', onclick: () => attempt('host:folder', id, true) }), button('Make them by themselves', { icon: 'clock', onclick: () => go('host', { id, tab: 'schedule' }) })), hint, list) }
    },

    schedule: id => {
        const list = h('section', { class: 'plate' }), make = { what: 'backup', how: 'day', at: '04:00', every: 6, command: '' }, form = h('div', { class: 'body' }), WORDS = { backup: ['archive', 'Make a backup'], restart: ['refresh', 'Restart, with a warning one minute before'], command: ['terminal-2', 'Run a command'] }
        const keep = async tasks => { if (await attempt('host:change', id, { tasks })) { toast('Saved'); draw() } }
        const draw = () => {
            const { tasks, keep: most } = find(id)
            list.replaceChildren(...tasks.length ? tasks.map(x => h('div', { class: 'list-row' }, icon(WORDS[x.what][0]), h('span', { class: 'grow' }, x.what === 'command' ? x.command : WORDS[x.what][1], h('small', {}, `${x.every ? `Every ${x.every === 1 ? 'hour' : `${x.every} hours`}` : `Every day at ${x.at}`}${x.last ? `  ·  last ${when(x.last)}` : ''}`)), iconButton('Remove', 'trash', { onclick: () => keep(tasks.filter(y => y.id !== x.id)) }))) : [h('div', { class: 'none' }, icon('clock'), h('b', {}, 'Nothing planned'), h('p', {}, 'A backup every day is a good start.'))], h('div', { class: 'body' }, numberField('Backups by schedule that are kept', most, async x => { await attempt('host:change', id, { keep: x }) }, { from: 1, to: 50, hint: 'Older ones are deleted. The ones made by hand stay.' })))
            form.replaceChildren(...[selectField('What', make.what, Object.entries(WORDS).map(([to, [, word]]) => [to, word.split(',')[0]]), x => { make.what = x; draw() }), selectField('When', make.how, [['day', 'Every day at a time'], ['hours', 'Every few hours']], x => { make.how = x; draw() }), make.how === 'day' ? textField('Time', make.at, x => { make.at = x }, { type: 'time' }) : numberField('Hours', make.every, x => { make.every = x }, { from: 1, to: 168 }), make.what === 'command' && textField('Command', make.command, x => { make.command = x }, { maxlength: 300, placeholder: 'say Welcome' })].filter(Boolean))
        }
        draw()
        return { node: h('div', { class: 'two' }, list, plate('Add', form, h('footer', {}, button('Add', { icon: 'plus', kind: 'btn-main', onclick: () => { if (make.what === 'command' && !make.command.trim()) return toast('Write the command first', 'bad'); keep([...find(id).tasks, { what: make.what, ...make.how === 'day' ? { at: make.at } : { every: make.every }, command: make.command }]) } })), h('div', { class: 'body' }, h('p', { class: 'hint' }, 'It works while the server runs. What is missed while the PC is off is not made up for.')))) }
    },

    network: id => {
        const one = find(id), top = h('div'), draw = () => { const now = find(id), on = now.state === 'running'; top.replaceChildren(plate('Addresses', facts([['On this PC', chip(door('127.0.0.1', now.port))], ['For friends in the same network', friendsAddress(now) ? chip(friendsAddress(now)) : 'This PC is in no network'], ['Port', String(now.port)], ['Answers', on ? state('ok', 'Yes, asked by the launcher') : state('off', 'Offline')]]))) }
        draw()
        return { set: draw, node: h('div', { class: 'two' }, h('div', { class: 'stack' }, top,
            plate('Friends outside your home', h('div', { class: 'body' }, h('p', {}, 'Your router keeps everybody outside. To let friends in, open its page and add a port forwarding:'), facts([['Protocol', 'TCP'], ['Port outside and inside', String(one.port)], ['To this device', servers().lan ?? 'No network']]), h('p', { class: 'hint' }, 'Friends then use your public IP address. Give it only to people you trust, and keep "Only players on my list" on. Many mobile and fibre connections have no public address of their own; then this way does not work.'), h('p', { class: 'hint' }, 'The launcher cannot test this from outside, so it does not say that it works. It never changes your router or the firewall by itself.')))),
        h('div', { class: 'stack' }, plate('Online for everybody, day and night', h('div', { class: 'body' }, h('p', {}, 'At Radhey Host the server has a public address and runs while your PC is off.'), h('ol', { class: 'points' }, ['Order a plan. It appears under My servers.', 'Make a backup here, or save the world as a zip file.', 'Put the files on the new server in the panel, under Files.'].map((x, i) => h('li', {}, h('span', { class: 'count' }, String(i + 1)), x)))), h('footer', {}, button('Save the world', { icon: 'download', onclick: () => go('host', { id, tab: 'worlds' }) }), button('See the plans', { icon: 'cloud', kind: 'btn-main', onclick: () => go('hosting', { tab: 'plans' }) }))),
            one.kind === 'fabric' && plate('Mods for friends', h('div', { class: 'body' }, h('p', {}, 'One file with the version, Fabric and all mods they need.')), h('footer', {}, button('Pack for friends', { icon: 'send', onclick: async () => { const made = await attempt('host:share', id); if (made) toast(`Saved with ${made.mods} mods`) } }))))) }
    },

    settings: id => {
        const node = h('div', { class: 'two' }), patch = {}, values = {}
        let alive = true, before = ''
        const read = async () => {
            const found = await attempt('host:settings', id), one = find(id)
            if (!alive || !found || !one) return
            for (const x of [patch, values]) for (const key of Object.keys(x)) delete x[key]
            const now = found.values, on = isOn(one), set = (key, value) => { values[key] = value }, mine = (key, value) => { patch[key] = value }
            const slider = memory(one.memory, x => mine('memory', x), 'Memory for the server', servers().advice.most)
            const save = async event => {
                event.preventDefault()
                // The server reads the first ones at its next start. The others are its own file and wait until it is off
                if (!Object.keys(patch).length && !Object.keys(values).length) return toast('Nothing was changed')
                if (await attempt('host:change', id, { ...patch, ...Object.keys(values).length && { settings: values } })) { toast(on ? 'Saved, for the next start' : 'Saved'); read() }
            }
            const locked = h('fieldset', { class: 'stack', disabled: on }, on && h('p', { class: 'hint offline' }, icon('info-circle'), 'Stop the server to change these.'), !one.proxy && [textField('Text in the server list', now.motd, x => set('motd', x), { lines: 2, maxlength: 200 }), numberField('Players at most', now['max-players'] ?? 20, x => set('max-players', x), { from: 1, to: 1000 }), ...gameFields(now, set), ...reachFields(now, set)], numberField('Port', one.port, x => mine('port', x), { from: 1024, to: 65535 }))
            const version = h('select', { class: 'input', 'aria-label': 'Version', disabled: true }, h('option', {}, one.version))
            call('host:versions', one.kind).then(list => { const some = list.filter(x => x.stable || x.id === one.version); version.replaceChildren(...some.map(x => h('option', { value: x.id, selected: x.id === one.version }, x.id))); version.disabled = on }).catch(() => {})
            node.replaceChildren(h('form', { class: 'plate', onsubmit: save }, h('header', {}, h('h2', {}, 'Settings')), h('div', { class: 'body' }, h('div', { class: 'pair' }, textField('Name', one.name, x => { if (x.trim()) mine('name', x) }, { maxlength: 40 }), textField('Description', one.about, x => mine('about', x), { maxlength: 300 })), slider.node, h('div', { class: 'checks' }, checkField('Start again after a crash', one.restart, x => mine('restart', x)), checkField('Start with the launcher', one.auto, x => mine('auto', x))), textField('Java options', found.jvm, x => mine('jvm', x), { maxlength: 2000, hint: 'Empty is right for almost everybody.' }), locked), h('footer', {}, h('button', { class: 'btn btn-main' }, 'Save changes'))),
                h('div', { class: 'stack' }, one.kind !== 'custom' && plate('Software', h('div', { class: 'body' }, h('p', {}, versionLine(one)), h('div', { class: 'row' }, h('span', { class: 'grow' }, version), button('Install', { icon: 'download', disabled: on || !!get().job, onclick: async () => { const to = version.value || one.version; if (await ask({ title: to === one.version ? 'Install the newest build?' : `Change to ${to}?`, text: 'The launcher makes a backup first. Worlds cannot go back to an older version, and mods and plugins have to fit the new one.', yes: 'Install' }) && await attempt('host:reinstall', id, { version: to })) { toast('Installed'); read() } } })), h('p', { class: 'hint' }, 'The same version again brings its newest build.'))),
                    plate('Java', h('div', { class: 'body' }, h('p', { class: 'hint' }, found.java ? 'This server runs with a Java of your own.' : 'Automatic: the launcher downloads the Java this version needs.'), found.java && h('span', { class: 'path' }, found.java), h('div', { class: 'row' }, button('Use my own Java', { disabled: on, onclick: () => attempt('host:pickJava', id).then(x => x && read()) }), found.java && button('Back to automatic', { onclick: () => attempt('host:change', id, { java: null }).then(x => x && read()) })))),
                    plate('Delete', h('div', { class: 'body' }, h('p', { class: 'hint' }, 'Worlds, backups and settings go to the recycle bin.'), h('div', {}, button('Delete server', { icon: 'trash', kind: 'btn-bad', disabled: on, onclick: async () => { if (await deleteServer(find(id))) go('hosting', { tab: 'mine' }) } }))))))
        }
        read()
        return { set: () => { const key = String(isOn(find(id))); if (before && key !== before) read(); before = key }, stop: () => { alive = false }, node }
    },
}

export default route => {
    const { id } = route, one = find(id)
    if (!one) return { node: h('div', { class: 'in' }, notice({ title: 'This server is gone', text: 'It was deleted.' }, { kind: 'warn', action: button('All servers', { onclick: () => go('hosting', { tab: 'mine' }) }) })) }
    const tabs = [['overview', 'Overview'], ['console', 'Console'], ['kit', 'Add-ons'], ['players', 'Players'], !one.proxy && ['worlds', 'Worlds'], one.addons && ['addons', one.addons === 'mods' ? 'Mods' : 'Plugins'], ['files', 'Files'], ['backups', 'Backups'], ['schedule', 'Schedule'], ['network', 'Network'], ['settings', 'Settings']].filter(Boolean)
    const tab = tabs.some(([x]) => x === route.tab) ? route.tab : 'overview', problem = problemPlace(), part = PARTS[tab](id, route)
    const light = h('span'), about = h('p'), buttons = h('div', { class: 'row' }), name = h('h1')
    let before = ''
    const set = () => {
        const now = find(id)
        if (!now) return go('hosting', { tab: 'mine' })
        light.replaceChildren(lightOf(now)); name.textContent = now.name
        about.textContent = [versionLine(now), now.up && `up for ${span(Date.now() - now.up)}`, now.players.length > 0 && `${now.players.length} online`, now.state === 'crashed' && now.problem?.text].filter(Boolean).join('  ·  ')
        const key = `${now.state}${!!get().job}${now.star}${now.port}`
        if (key !== before) { before = key; buttons.replaceChildren(...powerButtons(now), iconButton('More', 'dots', { 'aria-haspopup': 'menu', onclick: event => moreMenu(find(id), () => go('hosting', { tab: 'mine' }))(event) })) }
        part.set?.()
    }
    const off = onServers(set)
    set()
    return { same: set, stop: () => { off(); part.stop?.(); problem.stop() }, node: h('div', { class: 'in' }, h('button', { type: 'button', class: 'back', onclick: () => go('hosting', { tab: 'mine' }) }, icon('chevron-left'), 'My servers'),
        h('header', { class: 'host-top' }, tile(id, 128), h('div', {}, name, about, h('div', { class: 'row' }, light, h('span', { class: 'badge' }, 'On this PC'), one.played && !isOn(one) && h('small', {}, ago(one.played).replace('Played', 'Ran')))), buttons),
        h('div', { class: 'seg tabs', role: 'tablist', 'aria-label': one.name }, tabs.map(([to, word]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(to === tab), 'data-key': `tab-${to}`, onclick: () => go('host', { id, tab: to }) }, word))),
        problem, part.node) }
}
