/* Server Config: every line of server.properties with an explanation, the text in the server list as players see it, and the icon. */
import { h, icon, button, iconButton } from '../dom.js'
import { get, go } from '../store.js'
import { attempt, toast } from '../parts.js'
import { find, isOn } from '../local.js'
import { offHint, plate, waiting } from '../plates.js'
import { adviceFor, buildSections, checkValue, defaultOf } from '../addons/config/catalog.js'
import { LINE_WIDTH, centreLine, convertAmpersands, hasAmpersandCodes, insertCode, joinMotd, lineWidth, splitMotd } from '../addons/config/motdText.js'
import { CHAT_COLORS, STYLE_CODES, parseFormatted } from '../addons/lib/motd.js'
import { isSecret } from '../addons/lib/properties.js'

const written = text => parseFormatted(text).map(line => h('p', {}, line.map(x => h('span', { class: [x.obfuscated && 'magic'].filter(Boolean).join(' '), style: { ...x.color && { color: x.color }, ...x.bold && { 'font-weight': 700 }, ...x.italic && { 'font-style': 'italic' }, 'text-decoration': [x.underlined && 'underline', x.strikethrough && 'line-through'].filter(Boolean).join(' ') || 'none' } }, x.text))))

/* Any picture becomes the 64 by 64 points the game wants, cut to a square in the middle */
const small = file => new Promise((yes, no) => { const reader = new FileReader(); reader.onerror = no; reader.onload = () => { const picture = new Image(); picture.onerror = no; picture.onload = () => { const canvas = h('canvas', { width: 64, height: 64 }), side = Math.min(picture.width, picture.height), pen = canvas.getContext('2d'); pen.imageSmoothingQuality = 'high'; pen.imageSmoothingEnabled = side > 64; pen.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, 64, 64); yes(canvas.toDataURL('image/png')) }; picture.src = reader.result }; reader.readAsDataURL(file) })

export default id => {
    const node = h('div', { class: 'stack' }), changes = {}
    let alive = true, before = '', sections = [], values = {}, version = null, words = ''
    node.append(waiting('Reading server.properties'))
    const now = key => changes[key] ?? values[key]
    const picture = h('span', { class: 'tile' }), list = h('div', { class: 'stack' }), save = button('', { icon: 'device-floppy', kind: 'btn-main' }), undo = button('Undo', { kind: 'btn-quiet' })
    save.append('')
    const wrong = () => sections.flatMap(x => x.items).filter(x => x.key in changes && checkValue(x, changes[x.key]))
    const bar = () => { const n = Object.keys(changes).length, bad = wrong().length; save.lastChild.textContent = bad ? 'Something is not right yet' : n ? `Save ${n} ${n === 1 ? 'change' : 'changes'}` : 'Nothing changed'; save.disabled = !n || !!bad || isOn(find(id)) || !!get().job; undo.hidden = !n }
    const put = (key, value) => { if (value === (values[key] ?? null)) delete changes[key]; else changes[key] = value; bar() }

    /* ---- the text in the server list ---- */
    const motd = () => {
        const off = isOn(find(id)), { first, second, rest } = splitMotd(now('motd') ?? ''), seen = h('div', { class: 'motd' }), long = h('p', { class: 'hint' })
        let last = null
        const inputs = [first, second].map((text, i) => h('input', { class: 'input mono', value: text, disabled: off, maxlength: 150, spellcheck: 'false', 'aria-label': i ? 'Second line' : 'First line', onfocus: event => { last = event.currentTarget }, oninput: () => show() }))
        last = inputs[0]
        const show = store => {
            const text = joinMotd(inputs[0].value, inputs[1].value, rest)
            seen.replaceChildren(picture.cloneNode(true), h('div', {}, h('b', {}, find(id).name), ...written(text)), h('span', {}, `0/${now('max-players') ?? 20}`))
            const wide = inputs.filter(x => lineWidth(x.value) > LINE_WIDTH).length
            long.replaceChildren(...[wide > 0 && (wide === 2 ? 'Both lines are too wide, their ends are cut off in the list. ' : 'One line is too wide, its end is cut off in the list. '), hasAmpersandCodes(text) && h('button', { type: 'button', class: 'plain', onclick: () => { for (const x of inputs) x.value = convertAmpersands(x.value); show() } }, 'Turn the & codes into colours')].filter(Boolean))
            if (store !== false) put('motd', text)
        }
        const add = code => () => { const at = last, x = insertCode(at.value, at.selectionStart, at.selectionEnd, code); at.value = x.text; at.focus(); at.setSelectionRange(x.from, x.to); show() }
        const tools = h('fieldset', { class: 'row paints', disabled: off }, Object.entries(CHAT_COLORS).map(([code, x]) => h('button', { type: 'button', class: 'paint', title: x.name, 'aria-label': x.name, style: { background: x.hex }, onpointerdown: event => event.preventDefault(), onclick: add(code) })),
            Object.entries(STYLE_CODES).map(([code, word]) => h('button', { type: 'button', class: 'btn', onpointerdown: event => event.preventDefault(), onclick: add(code) }, word)), h('button', { type: 'button', class: 'btn', onpointerdown: event => event.preventDefault(), onclick: () => { last.value = centreLine(last.value); show() } }, 'Centre'))
        show(false)
        return plate('In the server list', h('div', { class: 'body' }, seen, tools, h('div', { class: 'stack' }, inputs), long))
    }

    /* ---- the icon ---- */
    const showIcon = async () => { const data = await attempt('kit:icon', id); if (alive) { picture.replaceChildren(data ? h('img', { src: data, alt: 'Icon of the server' }) : icon('photo')); node.querySelector('.motd .tile')?.replaceWith(picture.cloneNode(true)) } return data }
    const face = () => {
        const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true, onchange: async () => { const [one] = file.files; file.value = ''; if (!one) return; let data; try { data = await small(one) } catch { return toast('This file is no picture', 'bad') } if (await attempt('kit:setIcon', id, data)) { toast('The icon is set, for the next start'); showIcon() } } })
        return plate('Icon', h('div', { class: 'body' }, h('div', { class: 'row' }, picture, h('p', { class: 'hint grow' }, 'Any picture. The launcher makes it 64 by 64 points.')), file), h('footer', {}, button('Remove', { icon: 'trash', kind: 'btn-quiet', onclick: async () => { if (await attempt('kit:dropIcon', id)) { toast('Removed'); showIcon() } } }), button('Choose a picture', { icon: 'photo', onclick: () => file.click() })))
    }

    /* ---- one setting ---- */
    const row = x => {
        const off = isOn(find(id)), value = now(x.key), locked = ['server-port', 'online-mode'].includes(x.key), hint = h('small', { class: 'advice-line' }), tell = () => { const bad = x.key in changes && checkValue(x, changes[x.key]), good = !bad && adviceFor(x.key, now); hint.textContent = bad || good || ''; hint.classList.toggle('bad', !!bad); hint.hidden = !bad && !good }
        const set = next => { put(x.key, next); tell() }, base = { class: 'input', id: `set-${x.key}`, disabled: off || locked }
        const input = x.key === 'server-port' ? button(`Port ${find(id).port}, change it in Settings`, { onclick: () => go('host', { id, tab: 'settings' }) })
            : x.key === 'online-mode' ? h('span', { class: 'state', 'data-state': value === 'false' ? 'bad' : 'ok' }, value === 'false' ? 'Off' : 'On')
            : x.kind === 'bool' ? h('button', { type: 'button', class: 'switch', role: 'switch', id: base.id, disabled: base.disabled, 'aria-label': x.label, 'aria-checked': String((value ?? x.fallback) === 'true'), onclick: event => { const next = event.currentTarget.getAttribute('aria-checked') !== 'true'; event.currentTarget.setAttribute('aria-checked', String(next)); set(String(next)) } })
            : x.kind === 'select' ? h('select', { ...base, 'aria-label': x.label, onchange: event => set(event.target.value) }, [...x.options, ...value !== undefined && !x.options.some(([y]) => y === value) ? [[value, value]] : []].map(([to, word]) => h('option', { value: to, selected: to === (value ?? x.fallback) }, word)))
            : h('input', { ...base, 'aria-label': x.label, type: x.kind === 'number' ? 'number' : isSecret(x.key) ? 'password' : 'text', min: x.min, max: x.max, value: value ?? '', placeholder: x.fallback ?? '', spellcheck: 'false', autocomplete: 'off', oninput: event => set(event.target.value) })
        const usual = defaultOf(x.key, version)
        tell()
        return h('div', { class: 'setting', 'data-kind': x.kind }, h('div', {}, h('b', {}, x.label, x.unit && !x.label.toLowerCase().includes(x.unit.toLowerCase().replace(/s$/, '')) && h('small', {}, ` in ${x.unit}`)), h('p', {}, x.key === 'online-mode' ? 'Whether Mojang confirms who joins. It stays on: without it anybody can join under any name, your operators too. Only behind a proxy of your own it is switched off, by hand in the file.' : x.help), h('small', { class: 'from' }, [x.key, x.retired && 'not used by this version', usual !== undefined && usual !== null && usual !== '' && `usual: ${usual}`].filter(Boolean).join('  ·  ')), hint), input)
    }
    const drawList = () => {
        const some = sections.map(x => ({ ...x, items: x.items.filter(y => y.key !== 'motd' && (y.key in values || y.key in changes || !y.retired) && (!words || `${y.label} ${y.key} ${y.help}`.toLowerCase().includes(words))) })).filter(x => x.items.length)
        list.replaceChildren(...some.length ? some.map(x => h('section', { class: 'plate' }, h('header', {}, icon(x.icon), h('h2', {}, x.title)), x.items.map(row))) : [h('section', { class: 'plate' }, h('div', { class: 'none' }, h('b', {}, 'No setting with these words')))])
    }
    const read = async () => {
        const found = await attempt('kit:config', id)
        if (!alive || !found) return
        ({ values, version } = found); sections = buildSections(Object.keys(values), version)
        draw(); showIcon()
    }
    const draw = () => {
        const one = find(id), search = h('input', { class: 'input', type: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings', value: words, spellcheck: 'false', oninput: () => { words = search.value.trim().toLowerCase(); drawList() } })
        node.replaceChildren(...[offHint(one, 'Stop the server to change its settings.'), h('div', { class: 'two' }, motd(), face()), h('div', { class: 'tools flat' }, h('div', { class: 'search' }, icon('search'), search), iconButton('Open the file', 'file-text', { onclick: () => go('host', { id, tab: 'files', file: 'server.properties' }) }), undo, save), list].filter(Boolean))
        drawList(); bar()
    }
    save.onclick = async () => { if (await attempt('kit:setConfig', id, { ...changes })) { for (const key of Object.keys(changes)) delete changes[key]; toast('Saved, for the next start'); read() } }
    undo.onclick = () => { for (const key of Object.keys(changes)) delete changes[key]; draw() }
    read()
    return { node, stop: () => { alive = false }, set: () => { const key = `${isOn(find(id))}${!!get().job}`; if (before && key !== before && sections.length) draw(); before = key } }
}
