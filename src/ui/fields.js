/* Fields of a form, for the page that makes a server and for its settings later. Every one says at once what changed. */
import { h } from './dom.js'

let n = 0
const row = (word, input, hint) => { input.id ||= `field-${++n}`; return h('div', { class: 'field' }, h('label', { for: input.id }, word), input, hint && h('p', { class: 'hint' }, hint)) }
export const textField = (word, value, changed, { hint, lines, ...more } = {}) => { const input = h(lines ? 'textarea' : 'input', { class: 'input', value: value ?? '', autocomplete: 'off', spellcheck: 'false', rows: lines, ...more, oninput: () => changed(input.value) }); return row(word, input, hint) }
/* Only a whole number inside the limits is passed on; anything else is marked */
export const numberField = (word, value, changed, { from, to, hint }) => { const input = h('input', { class: 'input', type: 'number', min: from, max: to, step: 1, value: value ?? '', oninput: () => { const x = Number(input.value), good = input.value !== '' && Number.isInteger(x) && x >= from && x <= to; input.setAttribute('aria-invalid', String(!good)); if (good) changed(x) } }); return row(word, input, hint) }
export const selectField = (word, value, options, changed, { hint } = {}) => { const input = h('select', { class: 'input', onchange: () => changed(input.value) }, options.map(([to, text]) => h('option', { value: to, selected: to === value }, text))); return row(word, input, hint) }
export const checkField = (word, value, changed, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!value, onchange: event => changed(event.target.checked) }), h('span', {}, word, hint && h('small', { class: 'hint' }, hint)))
export const choiceField = (name, value, options, changed) => h('div', { class: 'choices', role: 'radiogroup' }, options.map(([to, word, text, more]) => h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: to, checked: to === value, disabled: more?.disabled, onchange: () => changed(to) }), h('span', {}, h('b', {}, word), text && h('small', {}, text)))))

export const MODES = [['survival', 'Survival'], ['creative', 'Creative'], ['adventure', 'Adventure'], ['spectator', 'Spectator']]
export const HARD = [['peaceful', 'Peaceful'], ['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']]
export const TYPES = [['minecraft:normal', 'Normal'], ['minecraft:flat', 'Flat'], ['minecraft:large_biomes', 'Large biomes'], ['minecraft:amplified', 'Amplified']]
const yes = x => x === true || x === 'true'
/* What server.properties decides about the game. `set(key, value)` takes one change */
export const gameFields = (x, set) => [
    h('div', { class: 'pair' }, selectField('Game mode', x.gamemode, MODES, y => set('gamemode', y)), selectField('Difficulty', x.difficulty, HARD, y => set('difficulty', y))),
    h('div', { class: 'checks' }, checkField('Players can hurt each other', yes(x.pvp ?? true), y => set('pvp', y), 'PvP'), checkField('Hardcore', yes(x.hardcore), y => set('hardcore', y), 'Who dies can only watch from then on'),
        checkField('The Nether can be entered', yes(x['allow-nether'] ?? true), y => set('allow-nether', y)), checkField('Command blocks work', yes(x['enable-command-block']), y => set('enable-command-block', y))),
]
export const reachFields = (x, set) => [
    h('div', { class: 'pair three' }, numberField('View distance', x['view-distance'] ?? 10, y => set('view-distance', y), { from: 3, to: 32 }), numberField('Simulation distance', x['simulation-distance'] ?? 8, y => set('simulation-distance', y), { from: 3, to: 32 }), numberField('Spawn protection', x['spawn-protection'] ?? 0, y => set('spawn-protection', y), { from: 0, to: 1000 })),
    h('p', { class: 'hint' }, 'In chunks and blocks. Lower distances make a server faster than anything else. Inside the spawn protection only operators can build.'),
]
