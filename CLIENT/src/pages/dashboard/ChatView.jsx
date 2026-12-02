import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { ArrowUp, FileUp, FolderUp, Paperclip, Plus, Square } from 'lucide-react';
import AttachmentChip from '../../components/AttachmentChip';
import Message from '../../components/Message';
import ModelPicker from '../../components/ModelPicker';
import Popover from '../../components/Popover';
import { greeting } from '../../lib/format';
import CategoryChip from './CategoryChip';
import useAttachments from './useAttachments';

const ease = [0.22, 1, 0.36, 1];
const VISIBLE_CHIPS = 6;

const SUGGESTIONS = [
    { title: 'Explain a concept', prompt: 'Explain how JWT authentication works, in simple terms with an example.' },
    { title: 'Write an email', prompt: 'Write a short, polite email asking my manager for leave next Friday.' },
    { title: 'Plan a meal', prompt: 'Give me a 20-minute high-protein vegetarian dinner recipe.' },
    { title: 'Review code', prompt: 'What are the most common mistakes beginners make in React, and how do I avoid them?' },
];

/** Round send button that turns into a Stop button while an answer is being written. */
function SendButton({ sending, canSend, onSend, onStop }) {
    let tone = 'bg-zinc-100 text-zinc-400';                                  // nothing to send
    if (sending) tone = 'bg-zinc-900 text-white hover:bg-zinc-700';         // stop
    else if (canSend) tone = 'bg-zinc-900 text-white hover:bg-zinc-700';    // send
    return (
        <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={sending ? onStop : onSend}
            disabled={!sending && !canSend}
            aria-label={sending ? 'Stop generating' : 'Send'}
            title={sending ? 'Stop generating' : 'Send'}
            className={`ml-auto flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-200 ${tone}`}
        >
            <AnimatePresence mode="wait" initial={false}>
                <motion.span key={sending ? 'stop' : 'send'}
                    initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}
                    transition={{ duration: 0.15 }} className="flex">
                    {sending ? <Square className="h-3.5 w-3.5 fill-current" /> : <ArrowUp className="h-4 w-4" strokeWidth={2.4} />}
                </motion.span>
            </AnimatePresence>
        </motion.button>
    );
}

/** The "+" button: attach files or a whole folder. */
function AttachMenu({ onFiles }) {
    const [open, setOpen] = useState(false);
    const fileInput = useRef(null);
    const folderInput = useRef(null);

    // React has no prop for folder picking; set the browser attribute directly
    useEffect(() => { folderInput.current?.setAttribute('webkitdirectory', ''); }, []);

    const pick = (input) => { setOpen(false); input.current?.click(); };
    const onChange = (e) => {
        if (e.target.files?.length) onFiles(e.target.files);
        e.target.value = ''; // allow picking the same file again
    };

    return (
        <>
            <input ref={fileInput} type="file" multiple hidden onChange={onChange} />
            <input ref={folderInput} type="file" multiple hidden onChange={onChange} />
            <Popover open={open} onClose={() => setOpen(false)} placement="top" className="w-60"
                trigger={
                    <motion.button whileTap={{ scale: 0.92 }} onClick={() => setOpen((o) => !o)} aria-label="Attach files" title="Attach files or a folder"
                        className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${open ? 'bg-zinc-200 text-zinc-900' : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'}`}>
                        <Plus className={`h-[1.15rem] w-[1.15rem] transition-transform duration-200 ${open ? 'rotate-45' : ''}`} strokeWidth={2.2} />
                    </motion.button>
                }>
                {[
                    [FileUp, 'Upload files', 'PDF, Word, code, text, CSV…', fileInput],
                    [FolderUp, 'Upload folder', 'A whole project or folder', folderInput],
                ].map(([Icon, label, hint, ref]) => (
                    <button key={label} onClick={() => pick(ref)} className="flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-zinc-50">
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-700"><Icon className="h-3.5 w-3.5" /></span>
                        <span>
                            <span className="block text-sm font-medium text-zinc-900">{label}</span>
                            <span className="block text-xs text-zinc-500">{hint}</span>
                        </span>
                    </button>
                ))}
            </Popover>
        </>
    );
}

/** Conversation thread + prompt box (attach, model picker, category chip, send / stop). */
export default function ChatView({
    chat, models, model, onModelChange, categories, activeCategory, onActiveCategoryChange, firstName, focusKey,
}) {
    const scroller = useRef(null);
    const threadEnd = useRef(null);
    const textareaRef = useRef(null);
    const dragDepth = useRef(0);
    const [dragging, setDragging] = useState(false);
    const [showAllFiles, setShowAllFiles] = useState(false);
    const files = useAttachments();
    const { messages, input, setInput, sending } = chat;

    // A new message was sent: scroll down to it
    useEffect(() => {
        threadEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages.length]);

    // While the answer is being written, follow it down - unless the user scrolled up to read
    const last = messages[messages.length - 1];
    const lastLength = last?.response?.length || 0;
    useEffect(() => {
        const el = scroller.current;
        if (!el) return;
        const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
        if (nearBottom) el.scrollTop = el.scrollHeight;
    }, [lastLength, last?.status]);

    // Auto-grow the prompt box
    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
    }, [input]);

    // Focus the prompt box when "New chat" is clicked
    useEffect(() => { textareaRef.current?.focus(); }, [focusKey]);

    const canSend = Boolean(input.trim() || files.ready.length) && !files.reading;

    const submit = (text = input) => {
        if (sending) return;
        if (files.reading) {
            toast('Still reading your files - one moment…', { icon: '⏳' });
            return;
        }
        if (!text.trim() && !files.ready.length) return;
        chat.send(text, files.ready);
        files.clear();
        setShowAllFiles(false);
    };

    // Drag & drop files or folders anywhere on the chat
    const onDragEnter = (e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
    };
    const onDragLeave = () => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
    };
    const onDrop = (e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        if (e.dataTransfer?.files?.length) files.addDataTransfer(e.dataTransfer);
    };

    const visibleFiles = showAllFiles ? files.items : files.items.slice(0, VISIBLE_CHIPS);
    const hiddenCount = files.items.length - visibleFiles.length;

    return (
        <div className="relative flex h-full flex-col"
            onDragEnter={onDragEnter} onDragOver={(e) => dragging && e.preventDefault()} onDragLeave={onDragLeave} onDrop={onDrop}>
            {/* drop overlay */}
            <AnimatePresence>
                {dragging && (
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
                        className="pointer-events-none absolute inset-3 z-30 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-zinc-300 bg-white/90 backdrop-blur-sm">
                        <motion.span initial={{ y: 6 }} animate={{ y: 0 }} className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-white">
                            <Paperclip className="h-5 w-5" />
                        </motion.span>
                        <p className="font-medium text-zinc-900">Drop files or folders to attach</p>
                        <p className="mt-1 text-sm text-zinc-500">PDF, Word, code, text, CSV, JSON, Markdown</p>
                    </motion.div>
                )}
            </AnimatePresence>

            <div ref={scroller} className="flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
                    {messages.length === 0 ? (
                        <div className="flex min-h-[55vh] flex-col justify-center">
                            <motion.h2 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}
                                className="text-3xl font-semibold tracking-tight text-zinc-900">
                                {greeting()}{firstName ? `, ${firstName}` : ''}.
                            </motion.h2>
                            <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.05, ease }}
                                className="mt-2 text-zinc-500">
                                Ask anything, or attach files with <span className="font-medium text-zinc-700">+</span>. Auto picks the best model for you.
                            </motion.p>
                            <div className="mt-8 grid gap-2.5 sm:grid-cols-2">
                                {SUGGESTIONS.map((s, i) => (
                                    <motion.button key={s.title}
                                        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.1 + i * 0.05, ease }}
                                        whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}
                                        onClick={() => submit(s.prompt)}
                                        className="rounded-xl border border-zinc-200 bg-white p-4 text-left shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-[border-color,box-shadow] hover:border-zinc-300 hover:shadow-md">
                                        <p className="text-sm font-medium text-zinc-900">{s.title}</p>
                                        <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{s.prompt}</p>
                                    </motion.button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-10">
                            {messages.map((m) => (
                                <Message key={m.id} msg={m} models={models} categories={categories}
                                    onRetry={chat.retry} onCompare={chat.startCompare} onPickCompare={chat.pickCompare}
                                    onCloseCompare={chat.closeCompare} onSaveToCategory={chat.saveToCategory} />
                            ))}
                            <div ref={threadEnd} />
                        </div>
                    )}
                </div>
            </div>

            <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/0 px-4 pb-5 pt-2 sm:px-6">
                <div className="mx-auto w-full max-w-3xl">
                    {/* Files shared earlier stay part of the conversation - no need to upload them again */}
                    {chat.files.length > 0 && (
                        <p className="mb-2 flex items-center justify-center gap-1.5 text-xs text-zinc-500" title={chat.files.map((f) => f.name).join(', ')}>
                            <Paperclip className="h-3 w-3" />
                            This chat remembers {chat.files.length} file{chat.files.length === 1 ? '' : 's'} - ask follow-up questions any time
                        </p>
                    )}
                    {/* Composer: the whole card shows focus (soft ring), not the textarea */}
                    <div className="rounded-[1.6rem] border border-zinc-200 bg-white p-2 shadow-[0_10px_40px_-16px_rgba(9,9,11,0.18)] transition-[border-color,box-shadow] duration-200 focus-within:border-zinc-300 focus-within:shadow-[0_0_0_4px_rgba(244,244,245,1),0_10px_40px_-16px_rgba(9,9,11,0.22)]">
                        {/* attached files */}
                        {files.items.length > 0 && (
                            <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto px-1 pb-1 pt-1">
                                <AnimatePresence initial={false}>
                                    {visibleFiles.map((f) => <AttachmentChip key={f.id} file={f} onRemove={files.remove} />)}
                                </AnimatePresence>
                                {hiddenCount > 0 && (
                                    <button onClick={() => setShowAllFiles(true)} className="rounded-xl border border-dashed border-zinc-300 px-3 text-[0.8rem] font-medium text-zinc-600 hover:bg-zinc-50">
                                        +{hiddenCount} more
                                    </button>
                                )}
                                {files.items.length > 1 && (
                                    <button onClick={() => { files.clear(); setShowAllFiles(false); }} className="px-1 text-[0.75rem] text-zinc-400 hover:text-zinc-700">
                                        Remove all
                                    </button>
                                )}
                            </div>
                        )}
                        <textarea
                            ref={textareaRef}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
                            }}
                            onPaste={(e) => { if (e.clipboardData?.files?.length) { e.preventDefault(); files.addFileList(e.clipboardData.files); } }}
                            rows={1}
                            placeholder={files.items.length ? 'Ask about your files…' : (chat.files.length ? 'Ask a follow-up question…' : 'Message PromptCraft…')}
                            aria-label="Message"
                            className="block max-h-[220px] w-full resize-none border-0 bg-transparent px-3 pb-1 pt-2.5 text-[0.97rem] leading-relaxed text-zinc-900 outline-none placeholder:text-zinc-400 focus:outline-none focus-visible:outline-none"
                        />
                        <div className="flex items-center gap-1 pt-1">
                            <AttachMenu onFiles={files.addFileList} />
                            <ModelPicker models={models} value={model} onChange={onModelChange} />
                            <CategoryChip categories={categories} value={activeCategory} onChange={onActiveCategoryChange} />
                            <SendButton sending={sending} canSend={canSend} onSend={() => submit()} onStop={chat.stop} />
                        </div>
                    </div>
                    <p className="mt-2 hidden text-center text-xs text-zinc-400 sm:block">
                        <span className="kbd">Enter</span> to send · <span className="kbd">Shift</span> + <span className="kbd">Enter</span> for a new line · drop files to attach · AI can make mistakes
                    </p>
                </div>
            </div>
        </div>
    );
}
