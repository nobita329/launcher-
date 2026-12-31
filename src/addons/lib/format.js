// Turning numbers and dates into text.
/** 1536 becomes "1.5 KB". */
export const formatBytes = (bytes) => { const units = ['B', 'KB', 'MB', 'GB', 'TB']; let at = 0; while (bytes >= 1024 && at < 4) { bytes /= 1024; at++; } return `${at ? bytes.toFixed(bytes < 10 ? 1 : 0) : Math.round(bytes)} ${units[at]}`; };
/** "1 player", "3 players". */
export const plural = (count, word, many = `${word}s`) => `${formatNumber(count)} ${count === 1 ? word : many}`;
/** 12345 becomes "12,345". */
export const formatNumber = (value) => Math.round(value).toLocaleString('en-US');
/** 1234 becomes "1.2k", 3400000 becomes "3.4M". */
export const formatCount = (value) => {
    if (value < 1000)
        return String(Math.round(value));
    if (value < 1e6)
        return `${(value / 1e3).toFixed(value < 1e4 ? 1 : 0).replace(/\.0$/, '')}k`;
    if (value < 1e9)
        return `${(value / 1e6).toFixed(value < 1e7 ? 1 : 0).replace(/\.0$/, '')}M`;
    return `${(value / 1e9).toFixed(1).replace(/\.0$/, '')}B`;
};
/** A length of time: "45s", "12m", "3h 12m", "2d 4h". */
export const formatDuration = (ms) => {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    if (seconds < 60)
        return `${seconds}s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60)
        return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24)
        return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
    const days = Math.floor(hours / 24);
    return hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`;
};
/** Game ticks (20 per second) as a length of time. */
export const formatTicks = (ticks) => formatDuration(ticks * 50);
/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date. */
export const timeAgo = (when, now = Date.now()) => {
    const at = typeof when === 'number' ? when : when.getTime();
    const seconds = Math.floor((now - at) / 1000);
    if (seconds < 45)
        return 'just now';
    if (seconds < 3600)
        return `${Math.max(1, Math.round(seconds / 60))} min ago`;
    if (seconds < 86400)
        return `${Math.round(seconds / 3600)} h ago`;
    if (seconds < 86400 * 30) {
        const days = Math.round(seconds / 86400);
        return days === 1 ? 'yesterday' : `${days} days ago`;
    }
    return formatDate(at);
};
/** "25 Dec 2026". */
export const formatDate = (when) => new Date(when).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
/** "25 Dec 2026, 14:05". */
export const formatDateTime = (when) => new Date(when).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
});
/** Time of day in the game: ticks 0 to 23999 as "06:00" to "05:59". */
export const formatDayTime = (ticks) => {
    const minutes = Math.floor((((ticks % 24000) + 24000) % 24000) * 0.06 + 360) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};
/** "minecraft:diamond_pickaxe" becomes "Diamond Pickaxe". */
export const prettyId = (id) => id
    .replace(/^[a-z0-9_.-]+:/, '')
    .split(/[_/]/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
