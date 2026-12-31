/* One player in full: health, belongings, statistics. Read from the files of the world, so a running server is asked to save first. */
import { h, button } from '../dom.js'
import { go } from '../store.js'
import { attempt, toast } from '../parts.js'
import { find, isOn } from '../local.js'
import { askText, facts, nothing, plate, waiting, when } from '../plates.js'
import { formatCount, formatNumber, formatTicks, prettyId } from '../addons/lib/format.js'

const MODES = ['Survival', 'Creative', 'Adventure', 'Spectator'], WORLDS = { overworld: 'Overworld', the_nether: 'Nether', the_end: 'The End' }
const spot = x => x && `${WORLDS[x.dimension] ?? prettyId(x.dimension)}, ${x.x} ${x.y} ${x.z}`
const far = m => m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`

export default (id, route) => {
    const name = route.who, node = h('div', { class: 'stack' }), says = h('div', { class: 'item-says', 'aria-live': 'polite' })
    let alive = true
    node.append(waiting(`Reading the file of ${name}`))
    const cell = (x, word) => {
        if (!x) return h('span', { class: 'item empty', title: word })
        const about = [x.customName && x.name, x.count > 1 && `${x.count} pieces`, x.durability && `${x.durability} uses left`, x.unbreakable && 'unbreakable', ...x.enchantments.map(y => y.text), x.contents?.length > 0 && `holds ${x.contents.map(y => `${y.count} ${y.name}`).slice(0, 6).join(', ')}${x.contents.length > 6 ? ' and more' : ''}`].filter(Boolean).join('  ·  '), show = () => { says.replaceChildren(h('b', {}, x.customName ?? x.name), about ? ` ${about}` : '') }
        return h('button', { type: 'button', class: 'item', 'data-tone': x.tone, 'aria-label': [x.customName ?? x.name, about].filter(Boolean).join(', '), onpointerenter: show, onfocus: show }, h('span', {}, x.label), x.count > 1 && h('b', {}, String(x.count)), x.enchantments.length > 0 && h('i', { class: 'shine' }), x.condition !== null && h('i', { class: 'wear', style: { '--part': `${Math.round(x.condition * 100)}%` }, 'data-low': x.condition < .2 || null }))
    }
    const hearts = (word, now, most, tone) => h('div', { class: 'vital', 'data-tone': tone }, h('span', {}, word), h('b', {}, `${Math.round(now * 10) / 10} of ${most}`), h('div', { class: 'blocks' }, h('i', { style: { '--part': `${Math.max(0, Math.min(100, now / most * 100))}%` } })))
    const read = async first => {
        if (first && find(id)?.state === 'running') await attempt('kit:refresh', id)
        const x = await attempt('kit:profileOf', id, name)
        if (!alive || x === undefined) return
        if (!x) return node.replaceChildren(h('section', { class: 'plate' }, nothing('users', `Nothing is saved about ${name} yet`, 'The server writes the file when somebody has played on it.')))
        const { file, stats, advancements } = x, one = find(id), on = isOn(one)
        node.replaceChildren(h('div', { class: 'tools flat' }, h('span', { class: 'hint grow' }, `Saved ${when(x.at)}`), button('Message', { icon: 'send', disabled: !one.players.includes(name), onclick: async () => { const text = await askText({ title: `Write to ${name}`, word: 'Message', yes: 'Send', most: 200 }); if (text && await attempt('host:player', id, name, 'tell', text)) toast('Sent') } }), button('Read again', { icon: 'refresh', onclick: () => read(true) })),
            h('div', { class: 'two' }, h('div', { class: 'stack' }, plate('Inventory', h('div', { class: 'body' }, h('div', { class: 'gear' }, h('div', { class: 'items one' }, [['head', 'Helmet'], ['chest', 'Chestplate'], ['legs', 'Leggings'], ['feet', 'Boots']].map(([key, word]) => cell(file.armour[key], word)), cell(file.offhand, 'Off hand')), h('div', { class: 'stack' }, h('div', { class: 'items' }, file.main.slice(9).map(y => cell(y))), h('div', { class: 'items' }, file.main.slice(0, 9).map((y, i) => { const c = cell(y); if (i === file.selectedSlot) c.classList.add('held'); return c })))), says)),
                plate('Ender chest', h('div', { class: 'body' }, file.ender.some(Boolean) ? h('div', { class: 'items' }, file.ender.map(y => cell(y))) : h('p', { class: 'hint' }, 'Empty.'))),
                stats && plate('What happened', facts([['Played', formatTicks(stats.playTicks)], ['Walked and travelled', far(stats.distance)], ['Blocks mined', formatNumber(stats.mined)], ['Things made', formatNumber(stats.crafted)], ['Mobs killed', formatNumber(stats.mobKills)], ['Players killed', formatNumber(stats.playerKills)], ['Deaths', formatNumber(stats.deaths)], ['Trades', formatNumber(stats.trades)]]))),
            h('div', { class: 'stack' }, plate('Right now', h('div', { class: 'body' }, hearts('Health', file.health, file.maxHealth, 'bad'), hearts('Food', file.food, 20, 'warn'), hearts('To the next level', file.progress * 100, 100, 'ok')), facts([['Level', String(file.level)], ['Mode', MODES[file.gameMode] ?? '?'], ['Where', spot(file.place)], file.spawn && ['Bed or spawn', spot(file.spawn)], file.lastDeath && ['Last death', spot(file.lastDeath)], file.effects.length > 0 && ['Effects', file.effects.map(y => `${y.name} ${y.level}`).join(', ')]]), h('footer', {}, button('On the map', { icon: 'map', onclick: () => go('host', { id, tab: 'kit', part: 'map' }) }))),
                stats && (stats.topMined.length > 0 || stats.topKilled.length > 0) && plate('Most of all', facts([...stats.topMined.slice(0, 4).map(([y, count]) => [`Mined ${prettyId(y)}`, formatCount(count)]), ...stats.topKilled.slice(0, 4).map(([y, count]) => [`Killed ${prettyId(y)}`, formatCount(count)])])),
                advancements && plate('Advancements', facts([['Done', String(advancements.done)], ...advancements.latest.slice(0, 5).map(y => [y.title, y.at ? when(y.at) : ''])])))),
            on ? h('p', { class: 'hint' }, 'All of this is as of the last save.') : '')
        says.textContent = 'Point at a thing to see what it is.'
    }
    read(true)
    return { node, stop: () => { alive = false } }
}
