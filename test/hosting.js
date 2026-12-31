/* What the two test files about servers share. */
import assert from 'node:assert/strict'
import { access, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { unzip } from '../src/core/zip.js'

export const there = path => access(path).then(() => true, () => false)
export const until = async (what, run) => { for (let i = 0; i < 400; i++) { const found = await run(); if (found) return found; await new Promise(go => setTimeout(go, 20)) } throw new Error(`Waited for: ${what}`) }
export const code = wanted => error => { assert.equal(error.code, wanted, error.stack); return true }
export const wish = async (w, more = {}) => ({ name: 'Test server', kind: 'paper', version: '26.4.1', memory: 1024, port: await w.launcher.hosting.port(26000 + Math.floor(Math.random() * 9000)), eula: true, settings: { motd: 'Hello', 'max-players': 12, gamemode: 'survival', pvp: false }, ...more })
/* A world as the game writes it: names and values, packed */
export const level = (name, version) => { const word = x => { const data = Buffer.from(x), size = Buffer.alloc(2); size.writeUInt16BE(data.length); return Buffer.concat([size, data]) }, text = (k, v) => Buffer.concat([Buffer.from([8]), word(k), word(v)]), tree = (k, ...inner) => Buffer.concat([Buffer.from([10]), word(k), ...inner, Buffer.from([0])]); return gzipSync(tree('', tree('Data', text('LevelName', name), tree('Version', text('Name', version)), Buffer.concat([Buffer.from([3]), word('GameType'), Buffer.from([0, 0, 0, 1])])))) }
export const save = async (folder, name = 'My world', version = '26.4.1') => { await mkdir(join(folder, 'region'), { recursive: true }); await writeFile(join(folder, 'level.dat'), level(name, version)); await writeFile(join(folder, 'region', 'r.0.0.mca'), 'chunks'); await writeFile(join(folder, 'session.lock'), 'x'); return folder }
export const names = async path => { const out = []; await unzip(path, x => { out.push(x); return false }, () => {}); return out }
