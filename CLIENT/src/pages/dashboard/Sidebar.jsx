import { motion } from 'framer-motion';
import { MessageSquare, History, FolderOpen, Plus, PanelLeft } from 'lucide-react';
import { initialsOf } from '../../lib/format';

const NAV = [['chat', 'Chat', MessageSquare], ['history', 'History', History], ['categories', 'Categories', FolderOpen]];

export default function Sidebar({
    tab, onTab, onNewChat, onClose, historyCount,
    categories, openCategoryId, onOpenCategory, onAddCategory,
    profile, onProfile,
}) {
    return (
        <div className="flex h-full w-64 flex-col border-r border-zinc-200 bg-zinc-50/80">
            <div className="flex h-14 items-center justify-between px-4">
                <a href="/" className="flex items-center gap-2.5">
                    <img src="/logo.svg" alt="" className="h-7 w-7" />
                    <span className="text-[0.95rem] font-semibold tracking-tight">PromptCraft</span>
                </a>
                <button onClick={onClose} className="btn-ghost rounded-md p-1.5" aria-label="Close sidebar">
                    <PanelLeft className="h-4 w-4" />
                </button>
            </div>

            <div className="px-3">
                <motion.button whileTap={{ scale: 0.98 }} onClick={onNewChat}
                    className="btn-dark flex h-9 w-full items-center justify-center gap-2 rounded-lg text-sm font-medium">
                    <Plus className="h-4 w-4" /> New chat
                </motion.button>
            </div>

            <nav className="mt-4 space-y-0.5 px-3">
                {NAV.map(([key, label, Icon]) => (
                    <button key={key} onClick={() => onTab(key)}
                        className={`relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ${tab === key ? 'font-medium text-zinc-900' : 'text-zinc-600 hover:text-zinc-900'}`}>
                        {tab === key && (
                            <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-lg border border-zinc-200 bg-white shadow-sm"
                                transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
                        )}
                        <Icon className="relative h-4 w-4" />
                        <span className="relative">{label}</span>
                        {key === 'history' && historyCount > 0 && (
                            <span className="relative ml-auto text-xs tabular-nums text-zinc-400">{historyCount}</span>
                        )}
                    </button>
                ))}
            </nav>

            <div className="mt-6 flex items-center justify-between px-5">
                <p className="text-[0.7rem] font-medium uppercase tracking-wider text-zinc-400">Categories</p>
                <button onClick={onAddCategory} className="btn-ghost rounded-md p-1" aria-label="Add category"><Plus className="h-3.5 w-3.5" /></button>
            </div>
            <div className="mt-1.5 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
                {categories.map((c) => (
                    <button key={c.id} onClick={() => onOpenCategory(c)}
                        className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ${openCategoryId === c.id ? 'bg-zinc-200/60 text-zinc-900' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
                        <span className="truncate">{c.name}</span>
                    </button>
                ))}
                {categories.length === 0 && <p className="px-2.5 py-1.5 text-sm text-zinc-400">No categories yet</p>}
            </div>

            <div className="border-t border-zinc-200 p-3">
                <button onClick={onProfile} className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-zinc-100">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-semibold text-white">{initialsOf(profile.name)}</span>
                    <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-zinc-900">{profile.name || 'Loading…'}</span>
                        <span className="block truncate text-xs text-zinc-500">{profile.email || 'Free plan'}</span>
                    </span>
                </button>
            </div>
        </div>
    );
}
