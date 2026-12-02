/** Centered icon + message for empty lists. */
export default function EmptyState({ icon: Icon, title, text, action }) {
    return (
        <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-400 shadow-sm">
                <Icon className="h-5 w-5" />
            </div>
            <p className="font-medium text-zinc-900">{title}</p>
            {text && <p className="mt-1 max-w-sm text-sm text-zinc-500">{text}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    );
}
