// src/api/client.js - axios instance with JWT access token + automatic, shared refresh
import axios from 'axios';

// Uses VITE_API_BASE env var in production, falls back to localhost for dev
export const API_BASE = import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000/api/v7';

const api = axios.create({
    baseURL: API_BASE,
    timeout: 12000,
});

/* ---------------- token helpers ---------------- */

export const getAccessToken = () => localStorage.getItem('access_token');
export const getRefreshToken = () => localStorage.getItem('refresh_token');

export const saveTokens = ({ access, refresh }) => {
    if (access) localStorage.setItem('access_token', access);
    if (refresh) localStorage.setItem('refresh_token', refresh);
};

export const clearTokens = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
};

/** Sign out: tell the server to blacklist the refresh token, then forget both tokens. */
export const logout = async () => {
    const refresh = getRefreshToken();
    try {
        if (refresh) await axios.post(`${API_BASE}/logout/`, { refresh }, { timeout: 5000 });
    } catch {
        // Even if the server can't be reached, sign out locally.
    }
    clearTokens();
    window.location.href = '/auth';
};

/* ---------------- attach the access token ---------------- */

api.interceptors.request.use(
    (config) => {
        const token = getAccessToken();
        if (token) config.headers.Authorization = `Bearer ${token}`;
        return config;
    },
    (err) => Promise.reject(err)
);

/* ---------------- refresh on 401 ---------------- */

// The server rotates refresh tokens (each one works only once), so when several
// requests fail at the same time they must all wait for ONE shared refresh call.
let refreshPromise = null;

const refreshAccessToken = () => {
    if (!refreshPromise) {
        const refresh = getRefreshToken();
        refreshPromise = (refresh
            ? axios.post(`${API_BASE}/token/refresh/`, { refresh }).then(({ data }) => {
                saveTokens(data); // new access token AND new (rotated) refresh token
                return data.access;
            })
            : Promise.reject(new Error('No refresh token'))
        ).finally(() => { refreshPromise = null; });
    }
    return refreshPromise;
};

api.interceptors.response.use(
    (res) => res,
    async (error) => {
        const originalReq = error.config;
        if (error.response?.status === 401 && originalReq && !originalReq._retry) {
            originalReq._retry = true;
            try {
                const access = await refreshAccessToken();
                originalReq.headers.Authorization = `Bearer ${access}`;
                return api(originalReq);
            } catch {
                // Refresh token expired or blacklisted: back to the sign-in page.
                clearTokens();
                window.location.href = '/auth';
            }
        }
        return Promise.reject(error);
    }
);

/* ---------------- streaming chat (ChatGPT-style) ---------------- */

/**
 * POST /ai/chat/stream/ (question + earlier turns + file ids) and call onEvent({type, ...}) for every
 * Server-Sent Event:
 * meta (which model answers), delta (next piece of text), done, error.
 * Pass an AbortController's signal to stop the answer (the Stop button).
 * axios can't read a response while it is still arriving, so this uses fetch.
 */
export async function streamChat({ prompt, model, history = [], attachmentIds = [], signal, onEvent }) {
    const send = (token) => fetch(`${API_BASE}/ai/chat/stream/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ prompt, model, history, attachment_ids: attachmentIds }),
        signal,
    });

    let res = await send(getAccessToken());
    if (res.status === 401) {
        try {
            res = await send(await refreshAccessToken());
        } catch (err) {
            if (err.name === 'AbortError') throw err;
            clearTokens();
            window.location.href = '/auth';
            throw err;
        }
    }
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const err = new Error(data.error || data.detail || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {   // one SSE event per blank-line-separated block
            const block = buffer.slice(0, end);
            buffer = buffer.slice(end + 2);
            const line = block.split('\n').find((l) => l.startsWith('data:'));
            if (line) onEvent(JSON.parse(line.slice(5).trim()));
        }
    }
}

export default api;
