import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import { ArrowLeft, CornerUpLeft, FolderOpen, Plus, Tag } from 'lucide-react';
import api from '../../api/client';
import EmptyState from '../../components/EmptyState';
import { iconFor, SUGGESTED_CATEGORIES } from '../../lib/categories';
import SavedRow from './SavedRow';

const ease = [0.22, 1, 0.36, 1];

/** All categories as cards, or the prompts saved in one category. */
export default function CategoriesView({ categories, openCategory, onOpenCategory, models, onOpenItem, onNewCategory, onNewChatHere }) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!openCategory) { setItems([]); return; }
        setLoading(true);
        api.get(`/category/user/${encodeURIComponent(openCategory.name.toLowerCase())}/`)
            .then(({ data }) => setItems(data))
            .catch(() => setItems([]))
            .finally(() => setLoading(false));
    }, [openCategory]);

    const deleteItem = async (item) => {
        const before = items;
        setItems((list) => list.filter((x) => x.id !== item.id)); // optimistic
        try {
            await api.delete(`/category/${item.id}/`);
            toast.success('Removed from category');
        } catch {
            setItems(before);
            toast.error('Could not delete');
        }
    };

    if (!openCategory) {
        return (
            <div className="h-full overflow-y-auto">
                <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
                    <div className="mb-6 flex items-center justify-between">
                        <p className="text-sm text-zinc-500">Group the prompts that work so you can find them again.</p>
                        <button onClick={() => onNewCategory('')} className="btn-dark flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium">
                            <Plus className="h-4 w-4" /> New category
                        </button>
                    </div>
                    {categories.length === 0 ? (
                        <EmptyState icon={FolderOpen} title="No categories yet" text="Start with one of these, or create your own."
                            action={
                                <div className="flex flex-wrap justify-center gap-2">
                                    {SUGGESTED_CATEGORIES.map((name) => {
                                        const Icon = iconFor(name);
                                        return (
                                            <button key={name} onClick={() => onNewCategory(name)} className="btn-outline flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm">
                                                <Icon className="h-3.5 w-3.5" /> {name}
                                            </button>
                                        );
                                    })}
                                </div>
                            } />
                    ) : (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {categories.map((c, i) => (
                                <motion.button key={c.id}
                                    initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(i, 9) * 0.03, ease }}
                                    whileHover={{ y: -2 }} onClick={() => onOpenCategory(c)}
                                    className="group flex items-center gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 text-left transition-[border-color,box-shadow] hover:border-zinc-300 hover:shadow-md">
                                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700">
                                        <c.icon className="h-4 w-4" />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-2 font-medium text-zinc-900">
                                            <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} /> {c.name}
                                        </span>
                                        <span className="text-sm text-zinc-500">View saved prompts</span>
                                    </span>
                                    <CornerUpLeft className="h-4 w-4 rotate-180 text-zinc-300 transition-colors group-hover:text-zinc-500" />
                                </motion.button>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="h-full overflow-y-auto">
            <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
                <button onClick={() => onOpenCategory(null)} className="mb-5 flex items-center gap-1.5 text-sm text-zinc-500 transition-colors hover:text-zinc-900">
                    <ArrowLeft className="h-4 w-4" /> All categories
                </button>
                <div className="mb-6 flex items-center gap-4">
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700">
                        <openCategory.icon className="h-5 w-5" />
                    </span>
                    <div className="flex-1">
                        <h2 className="text-xl font-semibold">{openCategory.name}</h2>
                        <p className="text-sm text-zinc-500">{loading ? 'Loading…' : `${items.length} saved prompt${items.length === 1 ? '' : 's'}`}</p>
                    </div>
                    <button onClick={() => onNewChatHere(openCategory)} className="btn-outline flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium">
                        <Plus className="h-4 w-4" /> New chat here
                    </button>
                </div>
                {loading && <div className="space-y-4">{[0, 1, 2].map((i) => <div key={i} className="space-y-2 px-4"><div className="shimmer h-3.5 w-2/3" /><div className="shimmer h-3 w-full" /></div>)}</div>}
                {!loading && items.length === 0 && (
                    <EmptyState icon={Tag} title="Nothing saved here yet"
                        text={`Use “Save to” on any answer, or start a chat with ${openCategory.name} selected so answers are saved here automatically.`} />
                )}
                {!loading && items.map((item, i) => (
                    <SavedRow key={item.id} item={item} index={i} models={models} onOpen={(it) => onOpenItem(it, true)} onDelete={deleteItem} />
                ))}
            </div>
        </div>
    );
}
