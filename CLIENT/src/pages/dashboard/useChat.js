import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import api, { streamChat } from '../../api/client';
import { errorMessage, uid } from '../../lib/format';
import { modelLabel } from '../../lib/models';
import { createTypewriter } from '../../lib/typewriter';

const AI_TIMEOUT = 120000; // AI answers can take a while

/** Friendly text for a failed streaming request (fetch errors look different from axios ones). */
const streamErrorMessage = (err) => {
    if (err.status === 429) return 'You are sending requests too quickly. Please wait a moment and try again.';
    if (err instanceof TypeError) return 'Cannot reach the server. Is the backend running?';
    return err.message || 'Something went wrong. Please try again.';
};

/** The earlier turns of the conversation, sent with every question so follow-ups have context. */
const historyBefore = (messages, messageId = null) => {
    const end = messageId ? messages.findIndex((m) => m.id === messageId) : messages.length;
    return messages.slice(0, end)
        .filter((m) => m.status === 'done' && m.response)
        .flatMap((m) => {
            const names = (m.attachments || []).map((a) => a.name).join(', ');
            const question = [m.prompt, names && `[Attached: ${names}]`].filter(Boolean).join('\n');
            return [{ role: 'user', content: question || '(files)' }, { role: 'assistant', content: m.response }];
        });
};

/** What history keeps about each file (the file itself is stored on the server). */
const fileSummary = (files = []) => files.map(({ id, name, kind, chars }) => ({ id, name, kind, chars: chars || 0 }));

/**
 * The current conversation: messages, the files shared in it, and everything you
 * can do - send (streamed word by word), stop, retry, compare, save.
 *
 * Every question is sent with the earlier messages and ALL files of the conversation,
 * so follow-up questions ("and what about page 2?") work without re-uploading.
 *
 * Message shape:
 *   { id, prompt, attachments, status: 'loading'|'streaming'|'done'|'error', response, model, requestedModel,
 *     latencyMs, error, stopped, cutOff, route, historyId, categoryItemId, categoryName, fromHistory,
 *     compare: { model, status, response, latencyMs, error } | null }
 */
export default function useChat({ model, models, activeCategory, onSaved, onUpdated }) {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState('');
    const [files, setFiles] = useState([]);                       // every file shared in this conversation
    const conversation = useRef({ id: null, creating: null });    // created when the first answer is saved
    const controllers = useRef({});                               // message id -> { stop } (Stop button)
    const sending = messages.some((m) => m.status === 'loading' || m.status === 'streaming');

    const updateMessage = (id, patch) =>
        setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m)));

    /** Create the conversation once (several answers may be saved at the same time). */
    const ensureConversation = (conv, title) => {
        if (conv.id) return Promise.resolve(conv.id);
        if (!conv.creating) {
            conv.creating = api.post('/conversations/', { title: title.slice(0, 120) || 'New chat' })
                .then(({ data }) => { conv.id = data.id; return data.id; })
                .catch((err) => { conv.creating = null; throw err; });
        }
        return conv.creating;
    };

    /** Save a finished answer into its conversation (and the active category). */
    const saveAnswer = async ({ id, conv, prompt, response, answeredBy, category, newFiles, historyId }) => {
        try {
            if (historyId) { // regenerated answer: update the saved turn instead of adding a new one
                const { data } = await api.patch(`/chat-history/${historyId}/`, { response, model: answeredBy });
                onUpdated(data);
            } else {
                const conversationId = await ensureConversation(conv, prompt || newFiles[0]?.name || 'Files');
                const { data: saved } = await api.post('/chat-history/', {
                    prompt, response, model: answeredBy, conversation: conversationId, attachments: fileSummary(newFiles),
                });
                onSaved(saved);
                updateMessage(id, { historyId: saved.id });
            }
        } catch (err) {
            console.error('Failed to save chat history:', err);
        }
        if (category) {
            try {
                const { data: item } = await api.post('/category/', { category: category.name, prompt, response });
                updateMessage(id, { categoryItemId: item.id, categoryName: category.name });
            } catch (err) {
                console.error('Failed to save to category:', err);
            }
        }
    };

    /** Ask the AI and show the answer as it is written. Stop keeps what was written so far. */
    const ask = async ({ id, prompt, chosenModel, category, newFiles = [], history, fileIds, historyId = null }) => {
        const conv = conversation.current; // keep saving into THIS conversation even if "New chat" is clicked meanwhile
        const controller = new AbortController();
        let answeredBy = chosenModel;
        let latencyMs = null;
        let failure = null;
        let stopped = false;

        // Smooth typing: text that arrives in bursts is revealed a little every frame
        const typer = createTypewriter((visible) => updateMessage(id, { status: 'streaming', response: visible, model: answeredBy }));
        controllers.current[id] = { stop: () => { stopped = true; controller.abort(); typer.stop(); } };

        try {
            await streamChat({
                prompt, model: chosenModel, history, attachmentIds: fileIds, signal: controller.signal,
                onEvent: (event) => {
                    if (event.type === 'meta') {
                        answeredBy = event.model;
                        // Auto mode (or an image sent to a text-only model): which model answers and why
                        if (event.route) updateMessage(id, { route: event.route });
                    } else if (event.type === 'delta') typer.push(event.text);
                    else if (event.type === 'done') latencyMs = event.latency_ms;
                    else if (event.type === 'error') failure = event.error;
                },
            });
        } catch (err) {
            if (err.name !== 'AbortError') failure = streamErrorMessage(err);
        }

        // Let the typing animation finish the last words - unless Stop was pressed,
        // in which case keep exactly the text that is on screen.
        if (!stopped) await typer.finish();
        const text = stopped ? typer.stop() : typer.received;
        delete controllers.current[id];

        if (!text) {
            updateMessage(id, stopped
                ? { status: 'done', response: '', model: answeredBy, stopped: true }
                : { status: 'error', error: failure || 'The AI returned an empty answer. Please try again.' });
            return;
        }
        updateMessage(id, { status: 'done', response: text, model: answeredBy, latencyMs, stopped, cutOff: Boolean(failure) });
        saveAnswer({ id, conv, prompt, response: text, answeredBy, category, newFiles, historyId });
    };

    /** Stop the answer that is being written (like ChatGPT's stop button). */
    const stop = () => Object.values(controllers.current).forEach((c) => c.stop());

    /** newFiles: files attached to THIS message ([{id, name, kind, chars, preview}] from useAttachments). */
    const send = (text = input, newFiles = []) => {
        const prompt = text.trim();
        if ((!prompt && !newFiles.length) || sending) return;
        const allFiles = [...files, ...newFiles];
        const id = uid();
        setFiles(allFiles);
        setMessages((list) => [...list, { id, prompt, attachments: newFiles, status: 'loading', requestedModel: model }]);
        setInput('');
        ask({
            id, prompt, chosenModel: model, category: activeCategory, newFiles,
            history: historyBefore(messages), fileIds: allFiles.map((f) => f.id),
        });
    };

    const retry = (msg) => {
        updateMessage(msg.id, { status: 'loading', error: null, response: '', stopped: false, cutOff: false, route: null });
        ask({
            id: msg.id, prompt: msg.prompt, chosenModel: msg.requestedModel || model, category: null,
            history: historyBefore(messages, msg.id), fileIds: files.map((f) => f.id), historyId: msg.historyId,
        });
    };

    /** Ask a second model the same question (no fallback, so it really is that model). */
    const startCompare = async (msg, compareModel) => {
        const sameRequest = (m) => m.compare?.model === compareModel;
        updateMessage(msg.id, { compare: { model: compareModel, status: 'loading' } });
        try {
            const { data } = await api.post('/ai/chat/', {
                prompt: msg.prompt, model: compareModel, fallback: false,
                history: historyBefore(messages, msg.id), attachment_ids: files.map((f) => f.id),
            }, { timeout: AI_TIMEOUT });
            updateMessage(msg.id, (m) => (sameRequest(m)
                ? { compare: { model: data.model, status: 'done', response: data.response, latencyMs: data.latency_ms } }
                : {}));
        } catch (err) {
            updateMessage(msg.id, (m) => (sameRequest(m)
                ? { compare: { model: compareModel, status: 'error', error: errorMessage(err) } }
                : {}));
        }
    };

    /** "Use this answer": swap in the compared answer and update the saved copies. */
    const pickCompare = async (msg) => {
        const c = msg.compare;
        if (c?.status !== 'done') return;
        updateMessage(msg.id, { response: c.response, model: c.model, requestedModel: c.model, route: null, latencyMs: c.latencyMs, compare: null });
        toast.success(`Now using ${modelLabel(c.model, models)}`);
        try {
            if (msg.historyId) {
                const { data } = await api.patch(`/chat-history/${msg.historyId}/`, { response: c.response, model: c.model });
                onUpdated(data);
            }
            if (msg.categoryItemId) {
                await api.patch(`/category/${msg.categoryItemId}/`, { response: c.response });
            }
        } catch (err) {
            console.error('Failed to update saved answer:', err);
            toast.error('Could not update the saved copy');
        }
    };

    const closeCompare = (msg) => updateMessage(msg.id, { compare: null });

    const saveToCategory = async (msg, category) => {
        try {
            const { data } = await api.post('/category/', { category: category.name, prompt: msg.prompt, response: msg.response });
            updateMessage(msg.id, { categoryItemId: data.id, categoryName: category.name });
            toast.success(`Saved to ${category.name}`);
        } catch {
            toast.error('Could not save to category');
        }
    };

    /** Start a fresh conversation. */
    const reset = () => {
        stop();
        conversation.current = { id: null, creating: null };
        setMessages([]);
        setFiles([]);
        setInput('');
    };

    /** Reopen a whole conversation from History: every message and every file come back. */
    const openConversation = (data) => {
        stop();
        conversation.current = { id: data.id, creating: null };
        setFiles(data.files || []);
        setMessages((data.turns || []).map((t) => ({
            id: uid(), prompt: t.prompt || '', response: t.response || '', status: 'done',
            model: t.model || '', requestedModel: t.model || '', attachments: t.attachments || [],
            fromHistory: t.timestamp, historyId: t.id,
        })));
    };

    /** Show a single saved item (older chats, or a prompt saved in a category). Follow-ups continue from it. */
    const openSaved = (item, fromCategory = false) => {
        stop();
        conversation.current = { id: null, creating: null };
        setFiles([]);
        setMessages([{
            id: uid(), prompt: item.prompt, response: item.response, status: 'done',
            model: item.model || '', requestedModel: item.model || '',
            attachments: (item.attachments || []).filter((a) => a.id),
            fromHistory: item.timestamp,
            historyId: fromCategory ? null : item.id,
            categoryItemId: fromCategory ? item.id : null,
            categoryName: fromCategory ? item.category : null,
        }]);
    };

    return {
        messages, input, setInput, sending, files,
        send, stop, retry, startCompare, pickCompare, closeCompare, saveToCategory, reset, openConversation, openSaved,
    };
}
