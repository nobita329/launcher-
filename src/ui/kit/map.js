/* World Map: the world from above, painted from the files of the server. Drag it, zoom it, put markers on it. */
import { h, icon, button, iconButton, size } from '../dom.js'
import { call } from '../store.js'
import { ask, attempt, dialog, menuAt, toast } from '../parts.js'
import { copy, find } from '../local.js'
import { numberField, selectField, textField } from '../fields.js'
import { waiting, when } from '../plates.js'
import { columnAt } from '../addons/map/paint.js'
import { formatNumber, prettyId } from '../addons/lib/format.js'

const SIDE = 512, THUMB = 128, SHARP = 20, NAMES = { overworld: 'Overworld', the_nether: 'Nether', the_end: 'The End' }
const TONES = [['blue', 'Blue'], ['green', 'Green'], ['orange', 'Orange'], ['red', 'Red'], ['purple', 'Purple'], ['grey', 'Grey']]
const nameOf = way => NAMES[way] ?? prettyId(way)
/* what stays while somebody looks at another page */
const kept = new Map()

export default id => {
    const mem = kept.get(id) ?? { world: null, place: 'overworld', x: 0, z: 0, zoom: .75, relief: true, grid: false, fresh: true }; kept.set(id, mem)
    const node = h('div', { class: 'stack' }), canvas = h('canvas', { class: 'map', tabindex: 0, 'aria-label': 'Map. Drag to move, plus and minus to zoom, arrow keys to walk.' }), pen = canvas.getContext('2d'), says = h('p', { class: 'map-says' }), busy = h('span', { class: 'map-busy', hidden: true }), side = h('div', { class: 'stack' }), tools = h('div', { class: 'tools flat' }), amount = h('p', { class: 'hint' })
    let alive = true, data = null, painted = new Map(), queue = [], working = 0, turn = 0, frame = 0, worker = null
    node.append(waiting('Looking for the regions of the world'))
    const jobs = new Map(); let n = 0
    const paint = async (bytes, mode) => {
        if (worker === null) try { worker = new Worker('kit/map-worker.js', { type: 'module' }); worker.onmessage = ({ data: x }) => { const job = jobs.get(x.n); jobs.delete(x.n); if (x.error) job?.no(new Error(x.error)); else job?.yes(x) }; worker.onerror = event => { event.preventDefault?.(); for (const job of jobs.values()) job.no(new Error('worker')); jobs.clear(); worker = false } } catch { worker = false }
        const here = async () => { const [{ readRegion }, { paintRegion }] = await Promise.all([import('../addons/map/region.js'), import('../addons/map/paint.js')]), region = await readRegion(bytes, mode); return { region, picture: paintRegion(region, mem.relief) } }
        return worker ? new Promise((yes, no) => { jobs.set(++n, { yes, no }); worker.postMessage({ n, bytes, mode, relief: mem.relief }) }).catch(error => { if (error.message === 'worker') return here(); throw error }) : here()
    }
    const place = () => data?.places.find(x => x.dimension === mem.place)
    const toScreen = (x, z) => [canvas.clientWidth / 2 + (x - mem.x) * mem.zoom, canvas.clientHeight / 2 + (z - mem.z) * mem.zoom], toWorld = (sx, sy) => [mem.x + (sx - canvas.clientWidth / 2) / mem.zoom, mem.z + (sy - canvas.clientHeight / 2) / mem.zoom]

    /* The nearest region that can be seen and is not painted yet comes first */
    const next = () => {
        const here = place()
        if (!here || !alive) return null
        const [x1, z1] = toWorld(0, 0), [x2, z2] = toWorld(canvas.clientWidth, canvas.clientHeight)
        return here.regions.filter(r => { const p = painted.get(r.name); return !(p && (p.full || p.none || mem.zoom <= .3)) && !queue.includes(r.name) && (r.x + 1) * SIDE > x1 && r.x * SIDE < x2 && (r.z + 1) * SIDE > z1 && r.z * SIDE < z2 })
            .sort((a, b) => Math.hypot(a.x * SIDE + 256 - mem.x, a.z * SIDE + 256 - mem.z) - Math.hypot(b.x * SIDE + 256 - mem.x, b.z * SIDE + 256 - mem.z))[0] ?? null
    }
    const load = async () => {
        if (working >= 2) return
        const one = next(), mine = turn, here = place()
        const lost = [...painted.values()].filter(x => x.none).length
        busy.hidden = !one && !working && !lost; busy.textContent = one || working ? `Painting, ${painted.size} of ${here?.regions.length ?? 0} parts` : `${lost === 1 ? 'One part' : `${lost} parts`} could not be read. Worlds from before Minecraft 1.16 cannot be painted`
        if (!one) return
        working++; queue.push(one.name)
        try {
            const bytes = await call('kit:region', id, here.way, one.name), { region, picture } = await paint(new Uint8Array(bytes), mem.place === 'the_nether' ? 'roofed' : 'surface')
            if (!alive || mine !== turn) return
            const full = h('canvas', { width: SIDE, height: SIDE }), thumb = h('canvas', { width: THUMB, height: THUMB })
            full.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(picture.buffer), SIDE, SIDE), 0, 0); thumb.getContext('2d').drawImage(full, 0, 0, THUMB, THUMB)
            painted.set(one.name, { full, thumb, region, used: performance.now() })
            // Sharp pictures need memory, so only the last ones are kept. The small ones stay
            const sharp = [...painted.values()].filter(x => x.full).sort((a, b) => a.used - b.used)
            for (const old of sharp.slice(0, Math.max(0, sharp.length - SHARP))) old.full = old.region = null
        } catch { if (alive && mine === turn) painted.set(one.name, { none: true }) } finally {
            working--; queue = queue.filter(x => x !== one.name)
            if (alive) { draw(); load() }
        }
        if (alive) load()
    }
    const mark = (x, z, colour, word, sign) => {
        const [sx, sy] = toScreen(x, z)
        if (sx < -80 || sy < -20 || sx > canvas.clientWidth + 80 || sy > canvas.clientHeight + 20) return
        pen.fillStyle = '#000'; pen.fillRect(sx - 6, sy - 6, 12, 12); pen.fillStyle = colour; pen.fillRect(sx - 4, sy - 4, 8, 8)
        if (sign) { pen.fillStyle = '#000'; pen.fillRect(sx - 1.5, sy - 1.5, 3, 3) }
        pen.font = '600 13px Plex, sans-serif'; const wide = pen.measureText(word).width
        pen.fillStyle = 'rgb(9 9 10 / .82)'; pen.fillRect(sx + 9, sy - 10, wide + 10, 20); pen.fillStyle = '#f4f4f5'; pen.textBaseline = 'middle'; pen.fillText(word, sx + 14, sy + .5)
    }
    const COLOURS = { blue: '#6aa5ff', green: '#4fd88b', orange: '#f0a35a', red: '#f08a8a', purple: '#c08af0', grey: '#c8c8d0' }
    const draw = () => { frame ||= requestAnimationFrame(() => { frame = 0; if (alive) now() }) }
    const now = () => {
        const w = canvas.clientWidth, hh = canvas.clientHeight, dpr = devicePixelRatio || 1, here = place()
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr) }
        pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.fillStyle = '#141416'; pen.fillRect(0, 0, w, hh)
        if (!here) return
        pen.imageSmoothingEnabled = mem.zoom < 1
        for (const r of here.regions) {
            const [sx, sy] = toScreen(r.x * SIDE, r.z * SIDE), wide = SIDE * mem.zoom
            if (sx > w || sy > hh || sx + wide < 0 || sy + wide < 0) continue
            const p = painted.get(r.name), picture = mem.zoom > .3 ? p?.full ?? p?.thumb : p?.thumb
            // Whole points of the screen, or thin lines show between two regions
            const [x1, y1, x2, y2] = [sx, sy, sx + wide, sy + wide].map(Math.round)
            if (picture) { pen.drawImage(picture, x1, y1, x2 - x1, y2 - y1); p.used = performance.now() } else { pen.fillStyle = p?.none ? '#2a1d1d' : '#1d1d20'; pen.fillRect(x1 + 1, y1 + 1, x2 - x1 - 2, y2 - y1 - 2) }
        }
        if (mem.grid) { const step = mem.zoom > 1.5 ? 16 : mem.zoom > .12 ? SIDE : SIDE * 8, [x1, z1] = toWorld(0, 0); pen.fillStyle = 'rgb(255 255 255 / .16)'; for (let x = Math.ceil(x1 / step) * step; toScreen(x, 0)[0] < w; x += step) pen.fillRect(Math.round(toScreen(x, 0)[0]), 0, 1, hh); for (let z = Math.ceil(z1 / step) * step; toScreen(0, z)[1] < hh; z += step) pen.fillRect(0, Math.round(toScreen(0, z)[1]), w, 1) }
        if (data.border && mem.place === 'overworld') { const { x, z, size: wide } = data.border, [sx, sy] = toScreen(x - wide / 2, z - wide / 2); pen.strokeStyle = '#6aa5ff'; pen.lineWidth = 2; pen.setLineDash([8, 6]); pen.strokeRect(sx, sy, wide * mem.zoom, wide * mem.zoom); pen.setLineDash([]) }
        if (data.spawn?.dimension === mem.place) mark(data.spawn.x, data.spawn.z, '#f4f4f5', 'Spawn', true)
        for (const x of data.markers) if (x.dimension === mem.place) mark(x.x, x.z, COLOURS[x.tone], x.name)
        for (const x of data.players) if (x.place.dimension === mem.place) mark(x.place.x, x.place.z, x.online ? '#4fd88b' : '#8b8b94', x.name)
    }
    const move = () => { draw(); load() }
    const zoom = (by, sx = canvas.clientWidth / 2, sy = canvas.clientHeight / 2) => { const [x, z] = toWorld(sx, sy); mem.zoom = Math.max(.03, Math.min(12, mem.zoom * by)); mem.x = x - (sx - canvas.clientWidth / 2) / mem.zoom; mem.z = z - (sy - canvas.clientHeight / 2) / mem.zoom; move() }
    const visit = (x, z, dimension = mem.place) => { if (dimension !== mem.place && data.places.some(y => y.dimension === dimension)) { mem.place = dimension; again(); bar() } mem.x = x; mem.z = z; mem.zoom = Math.max(mem.zoom, 1); move() }
    const again = () => { turn++; painted = new Map(); queue = [] }

    /* ---- the mouse and the keyboard ---- */
    let held = null
    canvas.addEventListener('pointerdown', event => { if (event.button) return; held = { x: event.offsetX, y: event.offsetY, at: [mem.x, mem.z], far: false }; canvas.setPointerCapture(event.pointerId) })
    canvas.addEventListener('pointermove', event => {
        if (held) { const dx = event.offsetX - held.x, dy = event.offsetY - held.y; if (Math.abs(dx) + Math.abs(dy) > 4) held.far = true; mem.x = held.at[0] - dx / mem.zoom; mem.z = held.at[1] - dy / mem.zoom; move() }
        const [x, z] = toWorld(event.offsetX, event.offsetY).map(Math.floor), p = painted.get(`r.${Math.floor(x / SIDE)}.${Math.floor(z / SIDE)}.mca`), spot = p?.region && columnAt(p.region, x, z)
        says.textContent = [`X ${x}  Z ${z}`, spot && `${prettyId(spot.block)} at height ${spot.y}`, spot?.biome && prettyId(spot.biome), mem.place === 'overworld' ? `Nether ${Math.floor(x / 8)} ${Math.floor(z / 8)}` : mem.place === 'the_nether' && `Overworld ${x * 8} ${z * 8}`].filter(Boolean).join('  ·  ')
    })
    canvas.addEventListener('pointerup', () => { held = null })
    canvas.addEventListener('pointercancel', () => { held = null })
    canvas.addEventListener('wheel', event => { event.preventDefault(); zoom(event.deltaY < 0 ? 1.25 : .8, event.offsetX, event.offsetY) }, { passive: false })
    canvas.addEventListener('contextmenu', event => { event.preventDefault(); const [x, z] = toWorld(event.offsetX, event.offsetY).map(Math.floor), spot = h('span', { class: 'map-spot', style: { left: `${event.offsetX}px`, top: `${event.offsetY}px` } }); canvas.parentElement.append(spot); menuAt(spot, [['plus', 'Marker here', () => marker({ x, z })], ['copy', `Copy ${x} ${z}`, () => copy(`${x} ${z}`, 'Copied')]]); setTimeout(() => spot.remove()) })
    canvas.addEventListener('keydown', event => { const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]; if (step) { event.preventDefault(); mem.x += step[0] * 80 / mem.zoom; mem.z += step[1] * 80 / mem.zoom; move() } else if (['+', '=', '-'].includes(event.key)) { event.preventDefault(); zoom(event.key === '-' ? .8 : 1.25) } })

    /* ---- markers ---- */
    const marker = (x = {}) => {
        const wish = { name: '', x: Math.round(mem.x), z: Math.round(mem.z), tone: 'blue', ...x, world: data.world, dimension: x.dimension ?? mem.place }
        const keep = async more => { const all = await attempt('kit:marker', id, { ...wish, ...more }); if (all && alive) { data.markers = all.filter(y => y.world === data.world); draw(); list() } return all }
        dialog(close => h('form', { method: 'dialog', onsubmit: async event => { event.preventDefault(); if (!wish.name.trim()) return toast('Give it a name', 'bad'); close(); if (await keep()) toast('Saved') } }, h('header', {}, h('h2', {}, x.id ? 'Marker' : 'New marker')), h('div', { class: 'body' }, textField('Name', wish.name, y => { wish.name = y }, { maxlength: 40 }), h('div', { class: 'pair three' }, numberField('X', wish.x, y => { wish.x = y }, { from: -3e7, to: 3e7 }), numberField('Z', wish.z, y => { wish.z = y }, { from: -3e7, to: 3e7 }), selectField('Colour', wish.tone, TONES, y => { wish.tone = y })), h('p', { class: 'hint' }, 'Only you see it, here in the launcher.')),
            h('footer', {}, x.id && button('Delete', { icon: 'trash', kind: 'btn-bad', onclick: () => { close(); keep({ gone: true }) } }), button('Cancel', { kind: 'btn-quiet', onclick: close }), h('button', { class: 'btn btn-main' }, 'Save'))))
    }
    const line = (sign, name, text, run, more) => h('div', { class: 'list-row' }, icon(sign), h('button', { type: 'button', class: 'grow plain-row', onclick: run }, name, h('small', {}, text)), more)
    const list = () => {
        const spot = x => `${nameOf(x.dimension)}, ${x.x} ${x.z}`
        side.replaceChildren(h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Places')), data.spawn && line('home', 'Spawn', `${data.spawn.x} ${data.spawn.y} ${data.spawn.z}`, () => visit(data.spawn.x, data.spawn.z, data.spawn.dimension)), data.markers.map(x => line('star', x.name, spot(x), () => visit(x.x, x.z, x.dimension), iconButton(`Edit ${x.name}`, 'pencil', { onclick: () => marker(x) }))), h('footer', {}, button('New marker', { icon: 'plus', onclick: () => marker() }))),
            h('section', { class: 'plate' }, h('header', {}, h('h2', {}, 'Players')), data.players.length ? data.players.slice(0, 30).map(x => line('users', x.name, `${spot(x.place)}  ·  ${x.online ? 'online, at the last save' : when(x.at)}`, () => visit(x.place.x, x.place.z, x.place.dimension), x.death && iconButton(`Last death of ${x.name}`, 'alert-triangle', { onclick: () => visit(x.death.x, x.death.z, x.death.dimension) }))) : h('p', { class: 'hint pad' }, 'Nobody has a place in this world yet.')))
    }
    const bar = () => {
        const all = place()?.regions ?? []
        amount.textContent = `${all.length === 1 ? 'One part' : `${formatNumber(all.length)} parts`}, ${size(all.reduce((sum, x) => sum + x.size, 0) || 1)}, painted from the files on this PC. A running server writes them every few minutes, "Save and read again" does it now. Only what players have visited is there.`
        tools.replaceChildren(...[data.worlds.length > 1 && h('select', { class: 'input', 'aria-label': 'World', onchange: event => { mem.world = event.target.value; mem.fresh = true; read() } }, data.worlds.map(x => h('option', { value: x, selected: x === data.world }, x === data.now ? `${x}, in use` : x))),
            data.places.length > 1 && h('div', { class: 'seg small', role: 'group', 'aria-label': 'Dimension' }, data.places.slice(0, 5).map(x => h('button', { type: 'button', 'aria-pressed': String(x.dimension === mem.place), onclick: () => { const was = mem.place; mem.place = x.dimension; const by = x.dimension === 'the_nether' && was === 'overworld' ? 1 / 8 : x.dimension === 'overworld' && was === 'the_nether' ? 8 : 0; mem.x *= by; mem.z *= by; again(); bar(); move() } }, nameOf(x.dimension)))),
            h('span', { class: 'grow' }),
            button('Relief', { 'aria-pressed': String(mem.relief), onclick: () => { mem.relief = !mem.relief; again(); bar(); move() } }), button('Grid', { 'aria-pressed': String(mem.grid), onclick: () => { mem.grid = !mem.grid; bar(); draw() } }),
            button('Go to', { icon: 'search', onclick: async () => { const wish = { x: Math.round(mem.x), z: Math.round(mem.z) }; if (await ask({ title: 'Go to', more: h('div', { class: 'pair' }, numberField('X', wish.x, y => { wish.x = y }, { from: -3e7, to: 3e7 }), numberField('Z', wish.z, y => { wish.z = y }, { from: -3e7, to: 3e7 })), yes: 'Go' })) visit(wish.x, wish.z) } }),
            iconButton('Save and read again', 'refresh', { onclick: async () => { if (find(id)?.state === 'running') await attempt('kit:refresh', id); again(); read() } }), iconButton('Save as a picture', 'photo', { onclick: () => { draw(); requestAnimationFrame(() => requestAnimationFrame(() => h('a', { href: canvas.toDataURL('image/png'), download: `${find(id).name} map.png` }).click())) } })].filter(Boolean))
    }
    const read = async () => {
        const found = await attempt('kit:map', id, mem.world)
        if (!alive || !found) return
        data = found; mem.world = found.world
        if (!found.places.length) return node.replaceChildren(h('section', { class: 'plate' }, h('div', { class: 'none' }, icon('map'), h('b', {}, 'There is no world to draw yet'), h('p', {}, 'Start the server once. The world is made then.'))))
        if (!place()) mem.place = found.places[0].dimension
        if (mem.fresh) { const { spawn } = found, near = place().regions; mem.x = spawn && spawn.dimension === mem.place ? spawn.x : near[0].x * SIDE + 256; mem.z = spawn && spawn.dimension === mem.place ? spawn.z : near[0].z * SIDE + 256; mem.fresh = false }
        if (!canvas.isConnected) node.replaceChildren(tools, h('div', { class: 'map-page' }, h('div', { class: 'map-in' }, canvas, busy, says, h('div', { class: 'map-zoom' }, iconButton('Closer', 'plus', { onclick: () => zoom(1.5) }), iconButton('Farther', 'minus', { onclick: () => zoom(1 / 1.5) }))), side), amount)
        bar(); list(); move()
    }
    const watch = new ResizeObserver(move); watch.observe(canvas)
    read()
    return { node, stop: () => { alive = false; watch.disconnect(); worker && worker.terminate?.(); cancelAnimationFrame(frame) } }
}
