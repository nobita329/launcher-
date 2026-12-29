/* A stand-in for the main process: sample data for looking at the screens in a normal browser. Never part of the app. */
(() => {
    const c = document.createElement('canvas'); c.width = c.height = 64
    const p = c.getContext('2d'); const box = (x, y, w, hh, f) => { p.fillStyle = f; p.fillRect(x, y, w, hh) }
    box(8, 8, 8, 8, '#c68a63'); box(8, 8, 8, 2, '#3a2a1d'); box(8, 10, 1, 2, '#3a2a1d'); box(15, 10, 1, 2, '#3a2a1d'); box(9, 12, 2, 1, '#fff'); box(13, 12, 2, 1, '#fff'); box(10, 12, 1, 1, '#33415c'); box(13, 12, 1, 1, '#33415c'); box(10, 14, 4, 1, '#8a4b3a')
    const DAY = 864e5, now = Date.now()
    const base = {
        app: { version: '0.1.0', clientId: true, memory: 16384, folder: 'C:\\Users\\Player\\AppData\\Local\\RadheyLauncher', platform: 'win32' },
        settings: { look: window.__look ?? 'dark', memory: 4096, java: null, hide: false, current: 'survival-7f3a' },
        account: { name: 'SamplePlayer', skin: c.toDataURL(), offline: false }, signIn: null, job: null, running: [],
        instances: [
            { id: 'survival-7f3a', name: 'Survival', version: '26.4.1', loader: { kind: 'fabric', version: '0.20.1' }, memory: null, ready: true, played: now - 3e6, created: now - 40 * DAY },
            { id: 'plain-newest-02', name: 'Newest version', version: '26.4.1', loader: null, memory: null, ready: false, played: null, created: now - 2 * DAY },
            { id: 'old-world-11', name: 'Old world', version: '1.12.2', loader: null, memory: null, ready: true, played: now - 9 * DAY, created: now - 200 * DAY },
            { id: 'friends-smp-9', name: 'Friends', version: '1.21.11', loader: { kind: 'fabric', version: '0.20.1' }, memory: 6144, ready: true, crashed: true, played: now - DAY, created: now - 90 * DAY }],
    }
    const add = (a, b) => { for (const [k, v] of Object.entries(b ?? {})) a[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] ? add({ ...a[k] }, v) : v; return a }
    const state = add(base, window.__state)
    const heard = {}
    const tell = () => heard.state?.(structuredClone(state))
    const calls = {
        state: () => structuredClone(state),
        versions: () => ({ latest: { release: '26.4.1', snapshot: '26.4.1' }, versions: ['26.4.1', '26.4', '26.3', '26.2', '26.1.2', '1.21.11', '1.21.10', '1.20.1', '1.16.5', '1.12.2', '1.8.9'].map(id => ({ id, type: 'release' })) }),
        fabric: v => v === '1.12.2' || v === '1.8.9' ? [] : ['0.20.1'],
        settings: x => { Object.assign(state.settings, x); tell(); return true },
        mods: () => window.__mods ?? [], findMods: () => window.__found ?? { mods: [], total: 0 },
        ...window.__calls,
    }
    window.launcher = { on: (name, run) => { heard[name] = run }, call: async (name, ...args) => {
        if (window.__fail?.[name]) return { ok: false, error: window.__fail[name] }
        return { ok: true, value: await (calls[name] ?? (() => true))(...args) }
    } }
})()
