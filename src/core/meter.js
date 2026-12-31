/* How much of the processor and the memory a running server takes. Windows is asked by one small helper that stays open as long
   as a server runs; starting a new one for every question would cost more than the servers themselves. */
import { execFile, spawn } from 'node:child_process'
import { cpus } from 'node:os'
import { createInterface } from 'node:readline'

const HELPER = `while ($null -ne ($line = [Console]::In.ReadLine())) { $out = @(); foreach ($i in $line.Split(' ')) { try { $p = [Diagnostics.Process]::GetProcessById([int]$i); $out += "$i,$([int64]$p.TotalProcessorTime.TotalMilliseconds),$($p.WorkingSet64)" } catch {} }; [Console]::Out.WriteLine($out -join ' ') }`
const cores = Math.max(1, cpus().length)

export class Meter {
    constructor(platform = process.platform) { this.platform = platform; this.last = new Map() }
    ask(line) {
        if (!this.helper) {
            const one = this.helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', HELPER], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
            const gone = () => { if (this.helper === one) this.helper = null; this.got?.(''); this.got = null }
            one.once('error', gone); one.once('exit', gone); one.stdin.on('error', () => {})
            createInterface({ input: one.stdout }).on('line', text => { this.got?.(text); this.got = null })
        }
        return new Promise(yes => { const timer = setTimeout(() => { this.got = null; yes('') }, 8000); this.got = text => { clearTimeout(timer); yes(text) }; this.helper.stdin.write(`${line}\n`) })
    }
    raw(pids) {
        if (this.platform === 'win32') return this.ask(pids.join(' '))
        return new Promise(yes => execFile('ps', ['-o', 'pid=,cputimes=,rss=', '-p', pids.join(',')], (error, out) => yes(error ? '' : out.trim().split('\n').map(x => { const [pid, time, size] = x.trim().split(/\s+/).map(Number); return `${pid},${time * 1000},${size * 1024}` }).join(' '))))
    }
    /* pid → { cpu: share of the whole computer in percent, memory: bytes }. The first answer for a process has no share yet */
    async read(pids) {
        const out = new Map()
        if (!pids.length || this.busy) return out
        this.busy = true
        try {
            const now = performance.now()
            for (const part of (await this.raw(pids)).split(' ')) {
                const [pid, used, memory] = part.split(',').map(Number)
                if (!pid || !Number.isFinite(used)) continue
                const old = this.last.get(pid)
                this.last.set(pid, { used, now })
                out.set(pid, { cpu: old && now > old.now ? Math.max(0, Math.min(100, (used - old.used) / (now - old.now) / cores * 100)) : null, memory })
            }
        } finally { this.busy = false }
        return out
    }
    forget(pid) { this.last.delete(pid) }
    close() { this.helper?.stdin.end(); this.helper = null; this.last.clear() }
}
