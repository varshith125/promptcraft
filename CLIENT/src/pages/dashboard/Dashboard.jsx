import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LogOut, Menu, PanelLeft, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { logout } from '../../api/client';
import Modal from '../../components/Modal';
import { initialsOf } from '../../lib/format';
import { useModels } from '../../lib/models';
import CategoriesView from './CategoriesView';
import ChatView from './ChatView';
import HistoryView from './HistoryView';
import Sidebar from './Sidebar';
import useChat from './useChat';
import useLibrary from './useLibrary';

const ease = [0.22, 1, 0.36, 1];
const tabAnim = {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -6 },
    transition: { duration: 0.25, ease },
};

/**
 * The signed-in app. This file only wires things together:
 *   useLibrary -> saved data (profile, history, categories)
 *   useChat    -> the current conversation
 *   Sidebar / ChatView / HistoryView / CategoriesView -> the screens
 */
export default function Dashboard() {
    const [tab, setTab] = useState('chat');
    const [sidebarOpen, setSidebarOpen] = useState(true);
    const [mobileNav, setMobileNav] = useState(false);
    const [openCategory, setOpenCategory] = useState(null);     // viewed in the Categories tab
    const [activeCategory, setActiveCategory] = useState(null); // new answers auto-save here
    const [focusKey, setFocusKey] = useState(0);
    const [profileOpen, setProfileOpen] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState(null); // null = dialog closed
    const [savingCategory, setSavingCategory] = useState(false);

    const library = useLibrary();
    const { models, model, setModel } = useModels();
    const chat = useChat({
        model, models, activeCategory,
        onSaved: library.addToHistory,
        onUpdated: library.replaceInHistory,
    });

    const goTab = (next) => {
        setTab(next);
        if (next !== 'categories') setOpenCategory(null);
        setMobileNav(false);
    };

    const newChat = () => {
        chat.reset();
        goTab('chat');
        setFocusKey((k) => k + 1);
    };

    const openSaved = (item, fromCategory = false) => {
        chat.openSaved(item, fromCategory);
        goTab('chat');
    };

    /** Reopen a conversation from History with all its messages and files. */
    const openHistoryEntry = async (entry) => {
        if (!entry.conversationId) {
            openSaved(entry.first); // an older single chat (saved before conversations existed)
            return;
        }
        try {
            const { data } = await api.get(`/conversations/${entry.conversationId}/`);
            chat.openConversation(data);
            goTab('chat');
        } catch {
            toast.error('Could not open this conversation');
        }
    };

    const openCategoryTab = (category) => {
        setOpenCategory(category);
        setTab('categories');
        setMobileNav(false);
    };

    const createCategory = async () => {
        setSavingCategory(true);
        const ok = await library.createCategory(newCategoryName || '');
        setSavingCategory(false);
        if (ok) setNewCategoryName(null);
    };

    let title = 'Categories';
    if (tab === 'chat') title = 'Chat';
    else if (tab === 'history') title = 'History';
    else if (openCategory) title = openCategory.name;

    const sidebar = (
        <Sidebar
            tab={tab} onTab={goTab} onNewChat={newChat}
            onClose={() => { setSidebarOpen(false); setMobileNav(false); }}
            historyCount={library.conversations.length}
            categories={library.categories}
            openCategoryId={tab === 'categories' ? openCategory?.id : null}
            onOpenCategory={openCategoryTab}
            onAddCategory={() => setNewCategoryName('')}
            profile={library.profile}
            onProfile={() => setProfileOpen(true)}
        />
    );

    return (
        <div className="flex h-screen overflow-hidden bg-white">
            {/* Desktop sidebar (collapsible) */}
            <motion.aside initial={false} animate={{ width: sidebarOpen ? 256 : 0 }} transition={{ duration: 0.3, ease }}
                className="hidden shrink-0 overflow-hidden md:block">
                {sidebar}
            </motion.aside>

            {/* Mobile sidebar (drawer) */}
            <AnimatePresence>
                {mobileNav && (
                    <motion.div className="fixed inset-0 z-40 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <div className="absolute inset-0 bg-zinc-950/30" onClick={() => setMobileNav(false)} />
                        <motion.div className="absolute inset-y-0 left-0 bg-white" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ duration: 0.3, ease }}>
                            {sidebar}
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>

            <main className="flex min-w-0 flex-1 flex-col">
                <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200/80 px-4">
                    <button onClick={() => setMobileNav(true)} className="btn-ghost rounded-md p-1.5 md:hidden" aria-label="Open menu"><Menu className="h-4 w-4" /></button>
                    {!sidebarOpen && (
                        <button onClick={() => setSidebarOpen(true)} className="btn-ghost hidden rounded-md p-1.5 md:block" aria-label="Open sidebar"><PanelLeft className="h-4 w-4" /></button>
                    )}
                    <AnimatePresence mode="wait">
                        <motion.h1 key={title} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}
                            className="text-[0.95rem] font-semibold">{title}</motion.h1>
                    </AnimatePresence>
                    {tab === 'chat' && chat.messages.length > 0 && (
                        <button onClick={newChat} className="btn-outline ml-auto flex h-8 items-center gap-1.5 rounded-lg px-3 text-[0.8rem] font-medium">
                            <Plus className="h-3.5 w-3.5" /> New chat
                        </button>
                    )}
                </header>

                <div className="relative min-h-0 flex-1">
                    <AnimatePresence mode="wait">
                        {tab === 'chat' && (
                            <motion.div key="chat" {...tabAnim} className="h-full">
                                <ChatView chat={chat} models={models} model={model} onModelChange={setModel}
                                    categories={library.categories} activeCategory={activeCategory} onActiveCategoryChange={setActiveCategory}
                                    firstName={library.profile.first} focusKey={focusKey} />
                            </motion.div>
                        )}
                        {tab === 'history' && (
                            <motion.div key="history" {...tabAnim} className="h-full">
                                <HistoryView conversations={library.conversations} history={library.history} loaded={library.historyLoaded} models={models}
                                    onOpen={openHistoryEntry} onDelete={library.deleteFromHistory} onNewChat={newChat} />
                            </motion.div>
                        )}
                        {tab === 'categories' && (
                            <motion.div key={`categories-${openCategory?.id || 'all'}`} {...tabAnim} className="h-full">
                                <CategoriesView categories={library.categories} openCategory={openCategory} onOpenCategory={setOpenCategory}
                                    models={models} onOpenItem={openSaved} onNewCategory={setNewCategoryName}
                                    onNewChatHere={(c) => { setActiveCategory(c); newChat(); }} />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </main>

            {/* New category */}
            <Modal open={newCategoryName !== null} onClose={() => setNewCategoryName(null)} title="New category">
                <input value={newCategoryName || ''} onChange={(e) => setNewCategoryName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && createCategory()}
                    placeholder="e.g. Programming" autoFocus maxLength={50} className="input-field h-11 px-3.5 text-sm" />
                <div className="mt-5 flex justify-end gap-2">
                    <button onClick={() => setNewCategoryName(null)} className="btn-outline rounded-lg px-4 py-2 text-sm font-medium">Cancel</button>
                    <button onClick={createCategory} disabled={savingCategory || !newCategoryName?.trim()} className="btn-dark rounded-lg px-4 py-2 text-sm font-medium">
                        {savingCategory ? 'Creating…' : 'Create'}
                    </button>
                </div>
            </Modal>

            {/* Account */}
            <Modal open={profileOpen} onClose={() => setProfileOpen(false)} title="Account">
                <div className="flex items-center gap-4">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-900 text-lg font-semibold text-white">{initialsOf(library.profile.name)}</span>
                    <div className="min-w-0">
                        <p className="truncate font-semibold">{library.profile.name}</p>
                        <p className="truncate text-sm text-zinc-500">{library.profile.email}</p>
                    </div>
                </div>
                <dl className="mt-6 divide-y divide-zinc-100 rounded-xl border border-zinc-200 text-sm">
                    {[['Username', library.profile.username], ['Member since', library.profile.dateJoined],
                      ['Saved prompts', library.history.length], ['Categories', library.categories.length]].map(([k, v]) => (
                        <div key={k} className="flex justify-between px-4 py-3">
                            <dt className="text-zinc-500">{k}</dt><dd className="font-medium text-zinc-900">{v}</dd>
                        </div>
                    ))}
                </dl>
                <button onClick={logout} className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 py-2.5 text-sm font-medium text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50">
                    <LogOut className="h-4 w-4" /> Sign out
                </button>
            </Modal>
        </div>
    );
}
