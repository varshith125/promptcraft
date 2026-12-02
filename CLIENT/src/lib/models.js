import { useEffect, useState } from 'react';
import { Sparkles, Zap, Route, Bot, Wand2 } from 'lucide-react';
import api from '../api/client';

/** "Auto": the backend router (services/router.py) picks the best model for each prompt. */
export const AUTO_MODEL = {
    id: 'auto',
    label: 'Auto',
    description: 'Picks the best model for each prompt',
    provider: 'auto',
    provider_label: 'Smart routing',
};

// Used until /ai/models/ answers (and if it ever fails). The real list comes from
// BACKEND/server/services/ai.py and only includes providers that have an API key.
export const FALLBACK_MODELS = [
    AUTO_MODEL,
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', description: 'Balanced speed and quality', provider: 'gemini', provider_label: 'Google Gemini' },
];

const PROVIDER_ICONS = { auto: Wand2, gemini: Sparkles, groq: Zap, openrouter: Route };
const STORAGE_KEY = 'pc_model';

const findModel = (id, models) => models.find((m) => m.id === id);

/** "groq:llama-3.3-70b-versatile" -> "llama-3.3-70b-versatile" when the model isn't in the list. */
export const modelLabel = (id, models = FALLBACK_MODELS) =>
    findModel(id, models)?.label || (id ? id.replace(/^[a-z]+:/, '') : 'Unknown model');

export const modelProvider = (id, models = FALLBACK_MODELS) =>
    findModel(id, models)?.provider || (id?.includes(':') ? id.split(':')[0] : 'gemini');

export const modelIcon = (id, models = FALLBACK_MODELS) => PROVIDER_ICONS[modelProvider(id, models)] || Bot;

/** Real models only (no "Auto") - used by Compare. */
export const realModels = (models) => models.filter((m) => m.id !== AUTO_MODEL.id);

/** [[providerLabel, [models...]], ...] in the order the backend sent them. */
export const groupByProvider = (models) => {
    const groups = new Map();
    models.forEach((m) => {
        const key = m.provider_label || m.provider || 'Models';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(m);
    });
    return [...groups.entries()];
};

/** Loads the model list from the backend and remembers the user's choice (Auto by default). */
export function useModels() {
    const [models, setModels] = useState(FALLBACK_MODELS);
    const [model, setModelState] = useState(() => localStorage.getItem(STORAGE_KEY) || AUTO_MODEL.id);

    useEffect(() => {
        api.get('/ai/models/')
            .then(({ data }) => {
                if (!data?.models?.length) return;
                const list = [AUTO_MODEL, ...data.models];
                setModels(list);
                setModelState((cur) => (list.some((m) => m.id === cur) ? cur : AUTO_MODEL.id));
            })
            .catch(() => {});
    }, []);

    const setModel = (id) => {
        localStorage.setItem(STORAGE_KEY, id);
        setModelState(id);
    };

    return { models, model, setModel };
}
