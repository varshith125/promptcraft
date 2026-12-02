import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import EmptyState from '../../components/EmptyState';
import { groupByDate } from '../../lib/format';
import IntegrityBadge from './IntegrityBadge';
import SavedRow from './SavedRow';

const matches = (entry, q) => entry.turns.some((t) =>
    (t.prompt || '').toLowerCase().includes(q) ||
    (t.response || '').toLowerCase().includes(q) ||
    (t.attachments || []).some((a) => (a.name || '').toLowerCase().includes(q)));

/** How a conversation looks in the list: its first question, latest answer, and counts. */
const toRow = (entry) => {
    const names = (entry.first.attachments || []).map((a) => a.name.split('/').pop());
    return {
        prompt: entry.first.prompt || names.join(', ') || 'Files',
        response: entry.last.response,
        timestamp: entry.timestamp,
        model: entry.last.model,
    };
};

const extrasFor = (entry) => [
    entry.turns.length > 1 && `${entry.turns.length} messages`,
    entry.fileCount > 0 && `${entry.fileCount} file${entry.fileCount === 1 ? '' : 's'}`,
].filter(Boolean);

/** Searchable list of conversations, grouped by date, with the hash-chain status on top. */
export default function HistoryView({ conversations, history, loaded, models, onOpen, onDelete, onNewChat }) {
    const [search, setSearch] = useState('');

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return q ? conversations.filter((entry) => matches(entry, q)) : conversations;
    }, [conversations, search]);

    let content;
    if (!loaded) {
        content = <div className="space-y-4">{[0, 1, 2, 3].map((i) => <div key={i} className="space-y-2 px-4"><div className="shimmer h-3.5 w-2/3" /><div className="shimmer h-3 w-full" /></div>)}</div>;
    } else if (conversations.length === 0) {
        content = (
            <EmptyState icon={History} title="No history yet" text="Every conversation is saved here, with its files, so you can find and continue it."
                action={<button onClick={onNewChat} className="btn-dark rounded-lg px-4 py-2 text-sm font-medium">Start a chat</button>} />
        );
    } else if (filtered.length === 0) {
        content = <EmptyState icon={Search} title="No matches" text={`Nothing in your history matches “${search}”.`} />;
    } else {
        content = (
            <div className="space-y-6">
                {groupByDate(filtered).map(([label, entries]) => (
                    <section key={label}>
                        <p className="mb-1 px-4 text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">{label}</p>
                        {entries.map((entry, i) => (
                            <SavedRow key={entry.key} item={toRow(entry)} extras={extrasFor(entry)} index={i} models={models}
                                onOpen={() => onOpen(entry)} onDelete={() => onDelete(entry)} />
                        ))}
                    </section>
                ))}
            </div>
        );
    }

    return (
        <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
                <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search your conversations, answers and files…"
                            className="input-field h-11 pl-10 pr-4 text-sm" />
                    </div>
                    <IntegrityBadge refreshKey={history.map((h) => `${h.id}:${h.model}`).join(',')} />
                </div>
                {content}
            </div>
        </div>
    );
}
