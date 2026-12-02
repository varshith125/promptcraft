import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import Popover from './Popover';
import { modelLabel, modelIcon, groupByProvider } from '../lib/models';

export default function ModelPicker({ models, value, onChange, placement = 'top', disabled = false }) {
    const [open, setOpen] = useState(false);
    const Icon = modelIcon(value, models);

    return (
        <Popover
            open={open}
            onClose={() => setOpen(false)}
            placement={placement}
            className="w-80"
            trigger={
                <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setOpen((o) => !o)}
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    className="btn-ghost flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium disabled:opacity-50"
                >
                    <Icon className="h-3.5 w-3.5" strokeWidth={2.2} />
                    <span className="max-w-[11rem] truncate">{modelLabel(value, models)}</span>
                    <ChevronDown className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
                </button>
            }
        >
            <div role="listbox" className="max-h-[22rem] overflow-y-auto">
                {groupByProvider(models).map(([provider, list], gi) => (
                    <div key={provider} className={gi > 0 ? 'mt-1 border-t border-zinc-100 pt-1' : ''}>
                        <p className="px-2.5 pb-1 pt-1.5 text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">{provider}</p>
                        {list.map((m) => {
                            const ItemIcon = modelIcon(m.id, models);
                            const active = m.id === value;
                            return (
                                <button
                                    key={m.id}
                                    type="button"
                                    role="option"
                                    aria-selected={active}
                                    onClick={() => { onChange(m.id); setOpen(false); }}
                                    className={`flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${active ? 'bg-zinc-100' : 'hover:bg-zinc-50'}`}
                                >
                                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700">
                                        <ItemIcon className="h-3.5 w-3.5" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-medium text-zinc-900">{m.label}</span>
                                        <span className="block text-xs text-zinc-500">{m.description}</span>
                                    </span>
                                    {active && <Check className="mt-1 h-4 w-4 text-zinc-900" />}
                                </button>
                            );
                        })}
                    </div>
                ))}
            </div>
        </Popover>
    );
}
