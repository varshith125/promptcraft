import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, FileCode2, FileText, FileType2, Image as ImageIcon, Loader2, X } from 'lucide-react';
import api from '../api/client';

const CODE_EXT = /\.(py|js|jsx|ts|tsx|java|kt|go|rs|rb|php|cs|cpp|c|h|sql|html|css|scss|vue|swift|sh|ps1|json|ya?ml|xml)$/i;

const iconFor = (file) => {
    if (file.kind === 'image') return ImageIcon;
    if (/\.pdf$/i.test(file.name)) return FileType2;
    if (CODE_EXT.test(file.name)) return FileCode2;
    return FileText;
};

const formatSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const formatChars = (chars) => (chars >= 1000 ? `${(chars / 1000).toFixed(chars < 10000 ? 1 : 0)}k chars` : `${chars} chars`);

/** Image thumbnail: the local preview while composing, or fetched from the server for reopened chats. */
function useThumbnail(file) {
    const [url, setUrl] = useState(file.preview || null);
    useEffect(() => {
        if (file.kind !== 'image' || file.preview || !file.id) return undefined;
        let objectUrl = null;
        let cancelled = false;
        api.get(`/files/${file.id}/content/`, { responseType: 'blob' })
            .then(({ data }) => {
                if (cancelled) return;
                objectUrl = URL.createObjectURL(data);
                setUrl(objectUrl);
            })
            .catch(() => {});
        return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
    }, [file.id, file.kind, file.preview]);
    return file.preview || url;
}

/**
 * One attached file. In the composer it shows reading / error state and a remove
 * button; in a sent message (no onRemove) it's a compact read-only chip.
 */
export default function AttachmentChip({ file, onRemove }) {
    const Icon = iconFor(file);
    const thumbnail = useThumbnail(file);
    const base = file.name.split('/').pop();
    const folder = file.name.includes('/') ? file.name.slice(0, file.name.lastIndexOf('/')) : '';
    const isError = file.status === 'error';

    let detail = file.kind === 'image' ? `Image${file.size ? ` · ${formatSize(file.size)}` : ''}` : formatSize(file.size);
    if (file.status === 'reading') detail = 'Reading…';
    else if (isError) detail = file.error;
    else if (file.kind !== 'image' && file.chars) detail = formatChars(file.chars) + (file.truncated ? ' · cut' : '');

    let badge;
    if (file.status === 'reading') badge = <Loader2 className="h-4 w-4 animate-spin" />;
    else if (isError) badge = <AlertCircle className="h-4 w-4" />;
    else if (thumbnail) badge = <img src={thumbnail} alt="" className="h-full w-full rounded-lg object-cover" />;
    else badge = <Icon className="h-4 w-4" />;

    return (
        <motion.div
            layout
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            title={isError ? `${file.name}: ${file.error}` : file.name}
            className={`group flex max-w-[15rem] items-center gap-2.5 rounded-xl border bg-white py-1.5 pl-1.5 pr-2 ${isError ? 'border-rose-200' : 'border-zinc-200'}`}
        >
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg ${isError ? 'bg-rose-50 text-rose-600' : 'bg-zinc-100 text-zinc-600'}`}>
                {badge}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8rem] font-medium text-zinc-900">{base}</span>
                <span className={`block truncate text-[0.7rem] ${isError ? 'text-rose-600' : 'text-zinc-500'}`}>{folder ? `${folder} · ` : ''}{detail}</span>
            </span>
            {onRemove && (
                <button onClick={() => onRemove(file.id)} className="rounded-md p-0.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700" aria-label={`Remove ${base}`}>
                    <X className="h-3.5 w-3.5" />
                </button>
            )}
        </motion.div>
    );
}
