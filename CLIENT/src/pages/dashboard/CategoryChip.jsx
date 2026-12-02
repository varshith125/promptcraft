import { useState } from 'react';
import { Tag, X } from 'lucide-react';
import Popover from '../../components/Popover';

/** Composer chip: pick a category so new answers are saved into it automatically. */
export default function CategoryChip({ categories, value, onChange }) {
    const [open, setOpen] = useState(false);

    const trigger = value ? (
        <span className="flex h-8 items-center gap-1.5 rounded-lg bg-blue-50 pl-2.5 pr-1 text-[0.8rem] font-medium text-blue-700">
            <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1.5"><Tag className="h-3.5 w-3.5" /> {value.name}</button>
            <button onClick={() => onChange(null)} className="rounded p-0.5 hover:bg-blue-100" aria-label="Stop saving to category"><X className="h-3.5 w-3.5" /></button>
        </span>
    ) : (
        <button onClick={() => setOpen((o) => !o)} className="btn-ghost flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium" title="Auto-save answers to a category">
            <Tag className="h-3.5 w-3.5" /> <span className="max-sm:hidden">Category</span>
        </button>
    );

    return (
        <Popover open={open} onClose={() => setOpen(false)} placement="top" className="w-60" trigger={trigger}>
            <p className="px-2.5 pb-1 pt-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">Auto-save answers to</p>
            {categories.length === 0 && <p className="px-2.5 py-2 text-sm text-zinc-500">Create a category first.</p>}
            <div className="max-h-60 overflow-y-auto">
                {categories.map((c) => (
                    <button key={c.id} onClick={() => { onChange(c); setOpen(false); }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${value?.id === c.id ? 'bg-zinc-100' : 'hover:bg-zinc-50'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} /> {c.name}
                    </button>
                ))}
            </div>
        </Popover>
    );
}
