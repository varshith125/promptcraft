import { CornerUpLeft, Trash2 } from 'lucide-react';
import { timeLabel } from '../../lib/format';
import { modelLabel } from '../../lib/models';
import { plainText } from '../../lib/text';

/**
 * One saved item in History (a conversation) or in a category's list.
 * item: {prompt, response, timestamp, model}; extras: small labels like "3 messages".
 */
export default function SavedRow({ item, models, onOpen, onDelete, index, extras = [] }) {
    return (
        <div
            style={{ animationDelay: `${Math.min(index, 10) * 30}ms` }}
            onClick={() => onOpen(item)}
            className="list-in group relative flex cursor-pointer items-start gap-4 rounded-xl px-4 py-3.5 transition-colors hover:bg-zinc-50"
        >
            <div className="min-w-0 flex-1">
                <p className="truncate text-[0.95rem] font-medium text-zinc-900">{item.prompt}</p>
                <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-zinc-500">{plainText(item.response)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                    <span>{timeLabel(item.timestamp)}</span>
                    {item.model && (<><span>·</span><span>{modelLabel(item.model, models)}</span></>)}
                    {extras.map((label) => (<span key={label} className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-zinc-500">{label}</span>))}
                </div>
            </div>
            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 max-md:opacity-100">
                <button onClick={(e) => { e.stopPropagation(); onOpen(item); }} className="btn-ghost rounded-md p-2" title="Open in chat" aria-label="Open in chat">
                    <CornerUpLeft className="h-4 w-4" />
                </button>
                <button onClick={(e) => { e.stopPropagation(); onDelete(item); }} className="rounded-md p-2 text-zinc-500 transition-colors hover:bg-rose-50 hover:text-rose-600" title="Delete" aria-label="Delete">
                    <Trash2 className="h-4 w-4" />
                </button>
            </div>
        </div>
    );
}
