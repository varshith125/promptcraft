import { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';

const ease = [0.22, 1, 0.36, 1];
const SIZES = { md: 'max-w-md', lg: 'max-w-xl' };

/** Animated dialog. Closes on Escape or a click on the backdrop. */
export default function Modal({ open, onClose, title, size = 'md', children }) {
    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => e.key === 'Escape' && onClose();
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    return (
        <AnimatePresence>
            {open && (
                <motion.div className="fixed inset-0 z-50 flex items-center justify-center p-4"
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                    <div className="absolute inset-0 bg-zinc-950/30 backdrop-blur-[2px]" onClick={onClose} />
                    <motion.div role="dialog" aria-modal="true" aria-label={title}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.98 }}
                        transition={{ duration: 0.25, ease }}
                        className={`relative max-h-[85vh] w-full overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-[0_24px_64px_-16px_rgba(9,9,11,0.3)] ${SIZES[size]}`}>
                        <div className="mb-5 flex items-center justify-between">
                            <h3 className="text-base font-semibold">{title}</h3>
                            <button onClick={onClose} className="btn-ghost rounded-md p-1" aria-label="Close"><X className="h-4 w-4" /></button>
                        </div>
                        {children}
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
