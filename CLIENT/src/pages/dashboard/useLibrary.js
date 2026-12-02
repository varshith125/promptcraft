import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { toCategory } from '../../lib/categories';

const EMPTY_PROFILE = { name: '', first: '', email: '', username: '', dateJoined: '' };

/**
 * The user's saved data: profile, chat history and categories.
 * Loads everything once on mount (or sends the user to /auth if not signed in).
 */
export default function useLibrary() {
    const [profile, setProfile] = useState(EMPTY_PROFILE);
    const [history, setHistory] = useState([]);
    const [historyLoaded, setHistoryLoaded] = useState(false);
    const [categories, setCategories] = useState([]);

    const fetchHistory = useCallback(async () => {
        try {
            const { data } = await api.get('/chat-history/user/');
            setHistory(data);
        } catch (err) {
            console.error('Failed to fetch chat history:', err);
        } finally {
            setHistoryLoaded(true);
        }
    }, []);

    const fetchCategories = useCallback(async () => {
        try {
            const { data } = await api.get('/get_categories/');
            setCategories(data.map(toCategory));
        } catch (err) {
            console.error('Failed to fetch categories:', err);
        }
    }, []);

    useEffect(() => {
        if (!localStorage.getItem('access_token')) {
            window.location.href = '/auth';
            return;
        }
        api.get('/profile/')
            .then(({ data }) => {
                const full = `${data.first_name || ''} ${data.last_name || ''}`.trim();
                setProfile({
                    name: full || data.username,
                    first: data.first_name || data.username,
                    email: data.email || '',
                    username: data.username,
                    dateJoined: new Date(data.date_joined).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
                });
            })
            .catch((err) => console.error('Profile fetch failed:', err));
        fetchHistory();
        fetchCategories();
    }, [fetchHistory, fetchCategories]);

    /** History changes made by the chat (new chat saved / answer switched). */
    const addToHistory = (item) => setHistory((h) => [item, ...h]);
    const replaceInHistory = (item) => setHistory((h) => h.map((x) => (x.id === item.id ? item : x)));

    /** Delete a whole conversation (messages + files), or a single older chat. */
    const deleteFromHistory = async (entry) => {
        const before = history;
        const belongs = entry.conversationId
            ? (x) => x.conversation === entry.conversationId
            : (x) => x.id === entry.first.id;
        setHistory((h) => h.filter((x) => !belongs(x))); // optimistic
        try {
            await api.delete(entry.conversationId ? `/conversations/${entry.conversationId}/` : `/chat-history/${entry.first.id}/`);
            toast.success('Deleted from history');
        } catch {
            setHistory(before);
            toast.error('Could not delete');
        }
    };

    /** History as the user thinks of it: one entry per conversation (older single chats stay single). */
    const conversations = groupConversations(history);

    /** Returns true when the category was created. */
    const createCategory = async (rawName) => {
        const name = rawName.trim();
        if (!name) return false;
        if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
            toast.error('That category already exists');
            return false;
        }
        try {
            await api.post('/Add-category/', { category_name: name });
            await fetchCategories();
            toast.success(`Created ${name}`);
            return true;
        } catch (err) {
            toast.error(err.response?.data?.detail || 'Could not create category');
            return false;
        }
    };

    return {
        profile, history, conversations, historyLoaded, categories,
        addToHistory, replaceInHistory, deleteFromHistory, createCategory,
    };
}

/**
 * Group saved turns (newest first, from /chat-history/user/) into conversations.
 * entry: { key, conversationId, turns (oldest first), first, last, timestamp, fileCount }
 */
function groupConversations(history) {
    const groups = new Map();
    history.forEach((item) => {
        const key = item.conversation ? `c${item.conversation}` : `h${item.id}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    });
    return [...groups.entries()].map(([key, items]) => {
        const turns = [...items].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp) || a.id - b.id);
        const last = turns[turns.length - 1];
        return {
            key,
            conversationId: turns[0].conversation || null,
            turns,
            first: turns[0],
            last,
            timestamp: last.timestamp,
            fileCount: turns.reduce((n, t) => n + (t.attachments?.length || 0), 0),
        };
    }).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}
