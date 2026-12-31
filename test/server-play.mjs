/* The server that the "Java" of the tests plays on Linux. java.js has the same one for Windows, where no script can be a program. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname } from 'node:path'
import { createInterface } from 'node:readline'

const args = process.argv.slice(2), say = (text, level = 'INFO') => console.log(`[12:00:00] [Server thread/${level}]: ${text}`)
if (args.includes('--installServer')) { const way = readFileSync(args[1], 'utf8').slice(5); if (way.startsWith('fail')) { console.log('No connection to the maven'); process.exit(1) } mkdirSync(dirname(way), { recursive: true }); writeFileSync(way, '-jar x'); process.exit(0) }
const proxy = args.indexOf('--port'), read = path => existsSync(path) ? readFileSync(path, 'utf8') : '', all = read('server.properties'), of = key => new RegExp(`^${key}=(.*)$`, 'm').exec(all)?.[1] ?? ''
if (proxy < 0 && !/eula=true/.test(read('eula.txt'))) { say('You need to agree to the EULA in order to run the server. Go to eula.txt for more info.'); process.exit(0) }
if (of('motd') === 'memory') { console.log('java.lang.OutOfMemoryError: Java heap space'); process.exit(1) }
const level = of('level-name'); if (level && !existsSync(`${level}/level.dat`)) { mkdirSync(level, { recursive: true }); writeFileSync(`${level}/level.dat`, 'x') }
const long = n => { const out = []; do { out.push(n > 127 ? n & 127 | 128 : n); n >>>= 7 } while (n); return Buffer.from(out) }
const text = Buffer.from('{"version":{"name":"26.4.1","protocol":1},"players":{"max":20,"online":0},"description":"x"}'), inside = Buffer.concat([Buffer.from([0]), long(text.length), text])
const door = createServer(line => { line.on('error', () => {}); line.once('data', () => line.end(Buffer.concat([long(inside.length), inside]))) })
door.on('error', () => { say('**** FAILED TO BIND TO PORT!', 'WARN'); process.exit(1) })
door.listen(Number(proxy < 0 ? of('server-port') : args[proxy + 1]), '0.0.0.0', () => { say('Grüße नमस्ते'); say('Done (1.234s)! For help, type "help"') })
let deaf = false
createInterface({ input: process.stdin }).on('line', line => {
    const [word, name] = line.split(' ')
    if (word === 'stop' || word === 'shutdown') { if (!deaf) { say('Stopping server'); process.exit(0) } }
    else if (word === 'hang') deaf = true
    else if (word === 'crash') { say('Encountered an unexpected exception', 'ERROR'); process.exit(1) }
    else if (word === 'save-all') say('Saved the game')
    else if (word === 'join') { say(`UUID of player ${name} is 11111111-2222-3333-4444-555555555555`); say(`${name} joined the game`) }
    else if (word === 'leave') say(`${name} left the game`)
    else if (word === 'tick') { say('The game is running normally'); say('Average time per tick: 4.0ms (Target: 50.0ms)') }
    // what Paper says, with the small marks it puts around the numbers
    else if (word === 'tps') say('TPS from last 1m, 5m, 15m: *20.0, 19.5, 18.25')
    else if (word === 'mspt') { say('Server tick times (avg/min/max) from last 5s, 10s, 1m:'); say('◴ 61.5/40.0/210.0, 58.0/38.5/220.0, 55.1/30.2/300.4') }
    else if (word === 'spark') { if (of('motd') === 'no spark') say('Unknown command. Type "/help" for help.'); else { say('[⚡] Profiler is now running!'); setTimeout(() => say('https://spark.lucko.me/AbCdEf1234'), 60) } }
    else if (word === 'op') { writeFileSync('ops.json', `[{"uuid":"1","name":"${name}","level":4}]`); say(`Made ${name} a server operator`) }
    else say(`heard ${line}`)
})
