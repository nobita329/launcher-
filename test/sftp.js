/* The other host: a real SFTP server that shows one folder and lets nobody write. For the tests of the Importer */
import { createReadStream, readdirSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import ssh2 from 'ssh2'

export const far = async folder => {
    const { Server, utils } = ssh2, key = utils.generateKeyPairSync('ed25519'), other = utils.generateKeyPairSync('ed25519'), STATUS = utils.sftp.STATUS_CODE, seen = { tries: [], wrote: 0 }
    const start = hostKey => new Promise(go => {
        const lines = new Set(), server = new Server({ hostKeys: [hostKey] }, client => {
            lines.add(client); client.on('error', () => {}); client.on('close', () => lines.delete(client))
            client.on('authentication', x => { if (x.method !== 'password') return x.reject(['password']); seen.tries.push(x.password); if (x.username === 'me.1a2b' && x.password === 'right') x.accept(); else x.reject(['password']) })
            client.on('ready', () => client.on('session', yes => yes().on('sftp', yes => {
                const sftp = yes(), open = new Map(); let n = 0
                const real = way => join(folder, posix.normalize(`/${way}`)), attrs = x => ({ mode: x.isDirectory() ? 0o40755 : 0o100644, uid: 0, gid: 0, size: x.size, atime: 0, mtime: 0 }), add = x => { const id = Buffer.alloc(4); id.writeUInt32BE(++n); open.set(n, x); return id }, get = id => open.get(id.readUInt32BE())
                sftp.on('REALPATH', (q, way) => sftp.name(q, [{ filename: posix.normalize(`/${way}`), longname: '', attrs: {} }]))
                for (const name of ['STAT', 'LSTAT']) sftp.on(name, (q, way) => { try { sftp.attrs(q, attrs(statSync(real(way)))) } catch { sftp.status(q, STATUS.NO_SUCH_FILE) } })
                sftp.on('OPENDIR', (q, way) => { if (/secret$/.test(way)) return sftp.status(q, STATUS.PERMISSION_DENIED); try { sftp.handle(q, add({ list: readdirSync(real(way)).map(x => ({ filename: x, longname: x, attrs: attrs(statSync(join(real(way), x))) })) })) } catch { sftp.status(q, STATUS.NO_SUCH_FILE) } })
                sftp.on('READDIR', (q, id) => { const x = get(id); if (x.done) return sftp.status(q, STATUS.EOF); x.done = true; sftp.name(q, x.list) })
                sftp.on('OPEN', (q, way, flags) => { if (flags & utils.sftp.OPEN_MODE.WRITE) { seen.wrote++; return sftp.status(q, STATUS.PERMISSION_DENIED) } if (/locked/.test(way)) return sftp.status(q, STATUS.PERMISSION_DENIED); sftp.handle(q, add({ way: real(way) })) })
                sftp.on('FSTAT', (q, id) => sftp.attrs(q, attrs(statSync(get(id).way))))
                sftp.on('READ', (q, id, from, size) => { const { way } = get(id); if (from >= statSync(way).size) return sftp.status(q, STATUS.EOF); const parts = []; createReadStream(way, { start: from, end: from + size - 1 }).on('data', x => parts.push(x)).on('end', () => sftp.data(q, Buffer.concat(parts))) })
                for (const name of ['WRITE', 'REMOVE', 'RENAME', 'MKDIR', 'RMDIR', 'SETSTAT']) sftp.on(name, q => { seen.wrote++; sftp.status(q, STATUS.PERMISSION_DENIED) })
                sftp.on('CLOSE', (q, id) => { open.delete(id.readUInt32BE()); sftp.status(q, STATUS.OK) })
            })))
        })
        server.listen(0, '127.0.0.1', () => go({ port: server.address().port, end: () => { for (const x of lines) x.end(); return new Promise(done => server.close(done)) } }))
    })
    return { seen, start: () => start(key.private), forged: () => start(other.private) }
}
