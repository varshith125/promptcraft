import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Copy, Check, GitCompareArrows, FolderPlus, RotateCcw, X, AlertCircle, History, Tag, Info, Square, Wand2,
} from 'lucide-react';
import AttachmentChip from './AttachmentChip';
import Markdown from './Markdown';
import Popover from './Popover';
import { modelLabel, modelIcon, realModels } from '../lib/models';

const ease = [0.22, 1, 0.36, 1];

const formatLatency = (ms) => (ms == null ? null : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

/** Grey placeholder lines shown while a model is answering. */
function AnswerSkeleton({ label }) {
    return (
        <div>
            <div className="mb-4 flex items-center gap-2 text-sm text-zinc-500">
                <span>Thinking{label ? ` with ${label}` : ''}</span>
                <span className="flex gap-1"><span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" /></span>
            </div>
            <div className="space-y-2.5">
                <div className="shimmer h-3 w-[92%]" />
                <div className="shimmer h-3 w-[78%]" />
                <div className="shimmer h-3 w-[85%]" />
                <div className="shimmer h-3 w-[40%]" />
            </div>
        </div>
    );
}

function ModelBadge({ model, models, latencyMs }) {
    const Icon = modelIcon(model, models);
    return (
        <span className="inline-flex items-center gap-1.5 text-[0.8rem] text-zinc-500">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 font-medium text-zinc-700">
                <Icon className="h-3 w-3" />
                {modelLabel(model, models)}
            </span>
            {latencyMs != null && <span className="tabular-nums">{formatLatency(latencyMs)}</span>}
        </span>
    );
}

/** "Auto · Coding" - shown when Auto mode picked the model (hover for the reason). */
function RouteChip({ route }) {
    if (!route) return null;
    return (
        <span className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-700" title={route.reason}>
            <Wand2 className="h-3 w-3" /> Auto · {route.label}
        </span>
    );
}

function ActionButton({ icon: Icon, label, onClick, active = false }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium transition-colors ${active ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'}`}
        >
            <Icon className="h-3.5 w-3.5" />
            {label}
        </button>
    );
}

/** One side of the side-by-side comparison. */
function CompareCard({ title, model, models, latencyMs, status, response, error, footer, highlight }) {
    return (
        <div className={`flex min-w-0 flex-col rounded-xl border bg-white ${highlight ? 'border-zinc-300' : 'border-zinc-200'}`}>
            <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2.5">
                <span className="text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">{title}</span>
                {status === 'done' && <ModelBadge model={model} models={models} latencyMs={latencyMs} />}
            </div>
            <div className="max-h-[26rem] flex-1 overflow-y-auto px-4 py-4">
                {status === 'loading' && <AnswerSkeleton label={modelLabel(model, models)} />}
                {status === 'error' && (
                    <p className="flex items-start gap-2 text-sm text-rose-600"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>
                )}
                {status === 'done' && <Markdown className="text-[0.92rem]">{response}</Markdown>}
            </div>
            {footer && <div className="border-t border-zinc-100 px-3 py-2.5">{footer}</div>}
        </div>
    );
}

export default function Message({
    msg, models, categories,
    onRetry, onCompare, onPickCompare, onCloseCompare, onSaveToCategory,
}) {
    const [copied, setCopied] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const [saveOpen, setSaveOpen] = useState(false);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(msg.response || '');
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch { /* clipboard blocked: ignore */ }
    };

    const otherModels = realModels(models).filter((m) => m.id !== msg.model);
    const compare = msg.compare;
    const compareRef = useRef(null);

    // Bring the comparison into view when it opens and again when the answer arrives
    useEffect(() => {
        if (!compare?.status) return;
        const t = setTimeout(() => compareRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 380);
        return () => clearTimeout(t);
    }, [compare?.status, compare?.model]);
    // The model we expected to answer: the router's pick in Auto mode, otherwise the user's choice
    const expected = msg.route?.model || msg.requestedModel;
    const fellBack = msg.status === 'done' && expected && expected !== 'auto' && msg.model && expected !== msg.model;

    return (
        <motion.div layout="position" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease }} className="space-y-5">
            {/* ---- user prompt (+ attached files) ---- */}
            <div className="flex flex-col items-end gap-2">
                {msg.attachments?.length > 0 && (
                    <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
                        {msg.attachments.slice(0, 8).map((f) => <AttachmentChip key={f.name} file={f} />)}
                        {msg.attachments.length > 8 && (
                            <span className="self-center text-xs text-zinc-500">+{msg.attachments.length - 8} more files</span>
                        )}
                    </div>
                )}
                {msg.prompt && (
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-[0.95rem] leading-relaxed text-zinc-900">
                        {msg.prompt}
                    </div>
                )}
            </div>

            {/* ---- assistant answer ---- */}
            <div className="flex gap-3.5">
                <img src="/logo.svg" alt="" className="mt-0.5 h-7 w-7 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                    {msg.status === 'loading' && <AnswerSkeleton label={modelLabel(msg.requestedModel, models)} />}

                    {/* answer being written: text grows word by word with a blinking cursor */}
                    {msg.status === 'streaming' && (
                        <>
                            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5"><ModelBadge model={msg.model} models={models} /><RouteChip route={msg.route} /></div>
                            <Markdown streaming>{msg.response}</Markdown>
                        </>
                    )}

                    {msg.status === 'error' && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-4 py-3">
                            <p className="flex items-start gap-2 text-sm text-rose-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{msg.error}</p>
                            <button onClick={() => onRetry(msg)} className="mt-2.5 flex items-center gap-1.5 text-sm font-medium text-rose-700 hover:text-rose-900">
                                <RotateCcw className="h-3.5 w-3.5" /> Try again
                            </button>
                        </div>
                    )}

                    {msg.status === 'done' && (
                        <>
                            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                <ModelBadge model={msg.model} models={models} latencyMs={msg.latencyMs} />
                                <RouteChip route={msg.route} />
                                {fellBack && (
                                    <span className="inline-flex items-center gap-1 text-xs text-amber-700" title="The model you picked was busy, so another one answered">
                                        <Info className="h-3 w-3" /> {modelLabel(msg.requestedModel, models)} was busy
                                    </span>
                                )}
                                {msg.fromHistory && (
                                    <span className="inline-flex items-center gap-1 text-xs text-zinc-400">
                                        <History className="h-3 w-3" /> Saved {new Date(msg.fromHistory).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                                    </span>
                                )}
                                {msg.categoryName && (
                                    <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-700">
                                        <Tag className="h-3 w-3" /> {msg.categoryName}
                                    </span>
                                )}
                                {msg.stopped && (
                                    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                                        <Square className="h-2.5 w-2.5 fill-current" /> Stopped
                                    </span>
                                )}
                                {msg.cutOff && (
                                    <span className="inline-flex items-center gap-1 text-xs text-amber-700">
                                        <AlertCircle className="h-3 w-3" /> Answer was cut off
                                    </span>
                                )}
                            </div>

                            {msg.response
                                ? <Markdown>{msg.response}</Markdown>
                                : <p className="text-sm text-zinc-500">You stopped this answer before it started.</p>}

                            {/* actions */}
                            <div className="-ml-2.5 mt-3 flex flex-wrap items-center gap-0.5">
                                {(msg.stopped || msg.cutOff) && <ActionButton icon={RotateCcw} label="Regenerate" onClick={() => onRetry(msg)} />}
                                {msg.response && <>
                                <ActionButton icon={copied ? Check : Copy} label={copied ? 'Copied' : 'Copy'} onClick={copy} />

                                <Popover
                                    open={pickerOpen}
                                    onClose={() => setPickerOpen(false)}
                                    className="max-h-80 w-72 overflow-y-auto"
                                    trigger={<ActionButton icon={GitCompareArrows} label="Compare" active={pickerOpen || !!compare} onClick={() => setPickerOpen((o) => !o)} />}
                                >
                                    <p className="px-2.5 pb-1 pt-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">Compare with</p>
                                    {otherModels.map((m) => {
                                        const Icon = modelIcon(m.id, models);
                                        return (
                                            <button key={m.id} onClick={() => { setPickerOpen(false); onCompare(msg, m.id); }}
                                                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-800 transition-colors hover:bg-zinc-50">
                                                <Icon className="h-3.5 w-3.5 text-zinc-500" /> {m.label}
                                                <span className="ml-auto text-xs text-zinc-400">{m.provider_label}</span>
                                            </button>
                                        );
                                    })}
                                </Popover>

                                <Popover
                                    open={saveOpen}
                                    onClose={() => setSaveOpen(false)}
                                    className="w-56"
                                    trigger={<ActionButton icon={FolderPlus} label="Save to" active={saveOpen} onClick={() => setSaveOpen((o) => !o)} />}
                                >
                                    <p className="px-2.5 pb-1 pt-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">Save to category</p>
                                    {categories.length === 0 && <p className="px-2.5 py-2 text-sm text-zinc-500">No categories yet.</p>}
                                    <div className="max-h-60 overflow-y-auto">
                                        {categories.map((c) => (
                                            <button key={c.id} onClick={() => { setSaveOpen(false); onSaveToCategory(msg, c); }}
                                                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-800 transition-colors hover:bg-zinc-50">
                                                <c.icon className="h-3.5 w-3.5 text-zinc-500" /> {c.name}
                                                {msg.categoryName?.toLowerCase() === c.name.toLowerCase() && <Check className="ml-auto h-3.5 w-3.5" />}
                                            </button>
                                        ))}
                                    </div>
                                </Popover>
                                </>}
                            </div>
                        </>
                    )}

                    {/* ---- side-by-side comparison ---- */}
                    <AnimatePresence initial={false}>
                        {compare && (
                            <motion.div
                                key="compare"
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.35, ease }}
                                className="overflow-hidden"
                            >
                                <div ref={compareRef} className="mt-5 scroll-mb-4 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3">
                                    <div className="mb-3 flex items-center justify-between px-1">
                                        <p className="flex items-center gap-2 text-sm font-medium text-zinc-800">
                                            <GitCompareArrows className="h-4 w-4 text-zinc-500" /> Compare answers
                                        </p>
                                        <button onClick={() => onCloseCompare(msg)} className="btn-ghost rounded-md p-1" aria-label="Close comparison">
                                            <X className="h-4 w-4" />
                                        </button>
                                    </div>
                                    <div className="grid gap-3 md:grid-cols-2">
                                        <CompareCard
                                            title="Current"
                                            model={msg.model}
                                            models={models}
                                            latencyMs={msg.latencyMs}
                                            status="done"
                                            response={msg.response}
                                            highlight
                                            footer={
                                                <button onClick={() => onCloseCompare(msg)} className="btn-outline w-full rounded-lg py-1.5 text-sm font-medium">
                                                    Keep this answer
                                                </button>
                                            }
                                        />
                                        <CompareCard
                                            title="Alternative"
                                            model={compare.model}
                                            models={models}
                                            latencyMs={compare.latencyMs}
                                            status={compare.status}
                                            response={compare.response}
                                            error={compare.error}
                                            footer={
                                                compare.status === 'done' ? (
                                                    <button onClick={() => onPickCompare(msg)} className="btn-dark w-full rounded-lg py-1.5 text-sm font-medium">
                                                        Use this answer
                                                    </button>
                                                ) : compare.status === 'error' ? (
                                                    <button onClick={() => onCompare(msg, compare.model)} className="btn-outline flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm font-medium">
                                                        <RotateCcw className="h-3.5 w-3.5" /> Try again
                                                    </button>
                                                ) : null
                                            }
                                        />
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </motion.div>
    );
}
