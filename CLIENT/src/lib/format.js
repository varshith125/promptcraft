// Small formatting helpers used across the dashboard.

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** Turn an axios error into one friendly sentence. */
export const errorMessage = (err) =>
    err?.response?.data?.error ||
    (err?.response?.status === 429 ? 'You are sending requests too quickly. Please wait a moment and try again.' : null) ||
    err?.response?.data?.detail ||
    (err?.code === 'ECONNABORTED' ? 'The AI took too long to respond. Please try again.' : null) ||
    (err?.message === 'Network Error' ? 'Cannot reach the server. Is the backend running?' : null) ||
    'Something went wrong. Please try again.';

export const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
};

/** Group items into Today / Yesterday / Previous 7 days / Older (empty groups removed). */
export const groupByDate = (items) => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const day = 86400000;
    const groups = [['Today', []], ['Yesterday', []], ['Previous 7 days', []], ['Older', []]];
    items.forEach((item) => {
        const t = new Date(item.timestamp).getTime();
        let idx = 3;
        if (t >= startOfToday) idx = 0;
        else if (t >= startOfToday - day) idx = 1;
        else if (t >= startOfToday - 7 * day) idx = 2;
        groups[idx][1].push(item);
    });
    return groups.filter(([, list]) => list.length);
};

/** "3:45 PM" for today, "12 Nov" otherwise. */
export const timeLabel = (ts) => {
    const d = new Date(ts);
    return new Date().toDateString() === d.toDateString()
        ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
        : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** "a1b2c3d4…9f8e" - readable short form of a 64-char hash. */
export const shortHash = (hash = '') => (hash.length > 16 ? `${hash.slice(0, 8)}…${hash.slice(-4)}` : hash);

export const initialsOf = (name = '?') =>
    name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase() || '?';
