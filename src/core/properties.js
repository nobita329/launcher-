/* server.properties: read, and changed line by line, so that notes and unknown keys stay as they are. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { save } from './files.js'

const open = text => text.replace(/\\(?:u([0-9a-f]{4})|(.))/gi, (all, code, sign) => code ? String.fromCharCode(parseInt(code, 16)) : { n: '\n', t: '\t', r: '\r' }[sign] ?? sign)
// Letters outside of ASCII are written as numbers: every version of the server reads them that way
const close = value => String(value).replace(/\r/g, '').replace(/[\\:=#!]/g, '\\$&').replace(/\n/g, '\\n').replace(/^ /, '\\ ').replace(/[^\x20-\x7e]/g, x => `\\u${x.charCodeAt(0).toString(16).padStart(4, '0')}`)
const LINE = /^\s*([^#!\s=:][^=:\s]*)\s*[=:]\s?(.*)$/

export const parse = text => Object.fromEntries(text.split(/\r?\n/).flatMap(line => { const found = LINE.exec(line); return found ? [[open(found[1]), open(found[2])]] : [] }))
export const edit = (text, changes) => {
    const left = new Map(Object.entries(changes))
    const lines = text.split(/\r?\n/).map(line => {
        const key = LINE.exec(line)?.[1]
        if (key === undefined || !left.has(open(key))) return line
        const value = left.get(open(key)); left.delete(open(key))
        return `${key}=${close(value)}`
    })
    while (lines.length && !lines.at(-1).trim()) lines.pop()
    return `${[...lines, ...[...left].map(([key, value]) => `${key}=${close(value)}`)].join('\n')}\n`
}
const at = root => join(root, 'server.properties')
const text = root => readFile(at(root), 'utf8').catch(error => { if (error.code === 'ENOENT') return ''; throw error })
export const read = async root => parse(await text(root))
export const change = async (root, changes) => save(at(root), edit(await text(root), changes))
