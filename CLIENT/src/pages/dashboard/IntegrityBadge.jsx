import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, Loader2, Link2, RefreshCw } from 'lucide-react';
import api from '../../api/client';
import Modal from '../../components/Modal';
import { shortHash } from '../../lib/format';

const ACTION_LABEL = { create: 'Chat saved', update: 'Answer changed', delete: 'Chat deleted' };

/**
 * Shows whether the user's history is intact, using the hash-chained audit log.
 * `refreshKey` changes whenever history changes, so the check re-runs.
 */
export default function IntegrityBadge({ refreshKey }) {
    const [result, setResult] = useState(null);
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState(false);
    const [entries, setEntries] = useState([]);

    const check = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await api.get('/audit/verify/');
            setResult(data);
        } catch {
            setResult(null);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { check(); }, [check, refreshKey]);

    const openDetails = async () => {
        setOpen(true);
        try {
            const { data } = await api.get('/audit/log/', { params: { limit: 8 } });
            setEntries(data);
        } catch {
            setEntries([]);
        }
    };

    let badge;
    if (loading) {
        badge = <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking history…</>;
    } else if (result?.valid) {
        badge = <><ShieldCheck className="h-3.5 w-3.5" /> Verified · {result.entries} log entries</>;
    } else if (result) {
        badge = <><ShieldAlert className="h-3.5 w-3.5" /> History changed outside the app</>;
    } else {
        return null;
    }
    const tone = loading ? 'border-zinc-200 text-zinc-500' : result?.valid ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700';

    return (
        <>
            <button onClick={openDetails} className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${tone}`}>
                {badge}
            </button>

            <Modal open={open} onClose={() => setOpen(false)} title="History integrity" size="lg">
                <p className="text-sm leading-relaxed text-zinc-600">
                    Every chat you save, change or delete is written to a <strong>hash chain</strong>. Each entry contains a
                    SHA-256 fingerprint of the chat and of the entry before it, so editing or deleting anything directly in
                    the database breaks the chain and shows up here.
                </p>

                {result && (
                    <div className={`mt-5 rounded-xl border p-4 ${result.valid ? 'border-emerald-200 bg-emerald-50/60' : 'border-rose-200 bg-rose-50/60'}`}>
                        <p className={`flex items-center gap-2 text-sm font-semibold ${result.valid ? 'text-emerald-800' : 'text-rose-800'}`}>
                            {result.valid ? <ShieldCheck className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                            {result.valid ? 'Chain intact - nothing was changed outside the app' : `${result.problems.length} problem(s) found`}
                        </p>
                        <p className="mt-1 text-xs text-zinc-600">{result.entries} log entries · {result.chats} chats checked</p>
                        {result.latest_hash && (
                            <p className="mt-2 break-all font-mono text-[0.7rem] text-zinc-500">Latest hash: {result.latest_hash}</p>
                        )}
                        {!result.valid && (
                            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-rose-700">
                                {result.problems.map((p) => <li key={p}>{p}</li>)}
                            </ul>
                        )}
                    </div>
                )}

                {entries.length > 0 && (
                    <div className="mt-6">
                        <p className="mb-3 text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">Latest entries</p>
                        <ol className="relative space-y-3 border-l border-dashed border-zinc-300 pl-5">
                            {entries.map((e) => (
                                <li key={e.seq} className="relative">
                                    <span className="absolute -left-[1.6rem] top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-zinc-300 bg-white">
                                        <Link2 className="h-2.5 w-2.5 text-zinc-500" />
                                    </span>
                                    <p className="text-sm text-zinc-900">
                                        <span className="font-medium">#{e.seq}</span> {ACTION_LABEL[e.action] || e.action}
                                        {e.chat_id != null && <span className="text-zinc-500"> · chat #{e.chat_id}</span>}
                                        <span className="text-zinc-400"> · {new Date(e.timestamp).toLocaleString()}</span>
                                    </p>
                                    <p className="font-mono text-[0.7rem] text-zinc-500">
                                        hash {shortHash(e.hash)} ← prev {shortHash(e.prev_hash)}
                                    </p>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}

                <div className="mt-6 flex justify-end">
                    <button onClick={check} className="btn-outline flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium">
                        <RefreshCw className="h-3.5 w-3.5" /> Check again
                    </button>
                </div>
            </Modal>
        </>
    );
}
