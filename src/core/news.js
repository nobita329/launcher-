/* What is new at Radhey Host: the articles from the feed of the blog, and the offer from the bar on top of the website.
   Everything is read as plain text. When the website cannot be reached or looks different, there is simply less to show. */
import { ask } from './net.js'

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' }
export const plainText = text => String(text ?? '').replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').replace(/<[^>]*>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, x) => { if (x[0] !== '#') return NAMED[x.toLowerCase()] ?? all; const n = /^#x/i.test(x) ? parseInt(x.slice(2), 16) : parseInt(x.slice(1), 10); return n > 31 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ' })
    .replace(/\s+/g, ' ').trim()

const cut = (value, most) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : ''
export class News {
    constructor(site) { this.site = site; this.origin = new URL(site).origin }
    /* A link leads into the website or nowhere */
    way(link) { try { const url = new URL(plainText(link), this.site); return url.origin === this.origin ? url.pathname + url.search + url.hash : null } catch { return null } }
    articles(feed) {
        const part = (item, name) => new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(item)?.[1]
        return [...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 12).map(([, item]) => ({ title: plainText(part(item, 'title')).slice(0, 140), text: plainText(part(item, 'description')).slice(0, 240), kind: plainText(part(item, 'category')).slice(0, 40), time: Date.parse(part(item, 'pubDate')) || null, way: this.way(part(item, 'link')) })).filter(x => x.title && x.way)
    }
    offer(page) {
        const bar = /<aside class="of-bar"[\s\S]*?<\/aside>/.exec(page)?.[0]
        if (!bar) return null
        const ends = Number(/offerClock\((\d{12,14})\)/.exec(bar)?.[1]) || null
        const [, link, text] = /<a href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(bar) ?? []
        const one = { title: plainText(/<b>([\s\S]*?)<\/b>/.exec(bar)?.[1]).replace(/:$/, '').slice(0, 60), text: plainText(text).slice(0, 140), code: /copyText\('([\w-]{2,40})'\)/.exec(bar)?.[1] ?? null, ends, way: link ? this.way(link) : null }
        return one.text && (!ends || ends > Date.now()) ? one : null
    }
    /* The plans for Minecraft with their prices, exactly as the website shows them. No answer means no prices, never a guess */
    tariffs(page) {
        const found = /<script type="application\/json" id="radhey-data">([\s\S]*?)<\/script>/.exec(page)?.[1]
        let lines
        try { lines = JSON.parse(found).lines } catch { return [] }
        return Object.entries(lines ?? {}).filter(([key, x]) => /^[\w-]{1,30}$/.test(key) && !x.draft && Array.isArray(x.plans)).map(([key, x]) => ({
            name: cut(x.name, 40), processor: cut(x.processor, 40),
            plans: x.plans.filter(y => /^[\w-]{1,30}$/.test(y.key ?? '') && cut(y.price, 20)).slice(0, 40).map(y => { const way = `/products/minecraft-${key}/${key}-${y.key}`; return { name: cut(y.name, 40), text: cut(y.for, 100), memory: Number(y.memory) || null, price: cut(y.price, 20), period: cut(y.period, 20), way: page.includes(way) ? way : '/minecraft' } }),
        })).filter(x => x.name && x.plans.some(y => y.way !== '/minecraft'))
    }
    async plans(signal) {
        if (this.prices?.length && Date.now() - this.priced < 18e5) return this.prices
        this.prices = this.tariffs(await ask(new URL('/minecraft', this.site).href, { signal, text: true, tries: 2, wait: 12000 })); this.priced = Date.now()
        return this.prices
    }
    /* Half an hour old is new enough */
    async get(signal) {
        if (this.known && Date.now() - this.asked < 18e5) return { ...this.known, offer: this.known.offer?.ends && this.known.offer.ends <= Date.now() ? null : this.known.offer }
        const get = way => ask(new URL(way, this.site).href, { signal, text: true, tries: 2, wait: 12000 }).catch(error => { if (error.code === 'CANCELLED') throw error; return null })
        const [feed, page] = await Promise.all([get('/blog/feed.xml'), get('/contact')])
        if (feed === null && page === null) return this.known ?? { articles: [], offer: null, offline: true }
        this.known = { articles: feed ? this.articles(feed) : this.known?.articles ?? [], offer: page ? this.offer(page) : null }
        this.asked = Date.now()
        return this.known
    }
}
