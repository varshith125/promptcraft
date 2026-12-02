import { useEffect, useRef, useState } from 'react';

// Public OAuth Client ID (not a secret). Set VITE_GOOGLE_CLIENT_ID in CLIENT/.env.
// When it's missing the whole block is hidden, so the app works without Google sign-in.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let scriptPromise = null;
const loadGoogleScript = () => {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!scriptPromise) {
        scriptPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = SCRIPT_SRC;
            s.async = true;
            s.defer = true;
            s.onload = resolve;
            s.onerror = () => { scriptPromise = null; reject(new Error('Could not load Google sign-in')); };
            document.head.appendChild(s);
        });
    }
    return scriptPromise;
};

/**
 * Official "Sign in with Google" button (Google Identity Services).
 * Calls onCredential(idToken) after the user picks an account; the backend verifies it.
 */
export default function GoogleSignIn({ onCredential, text = 'continue_with' }) {
    const ref = useRef(null);
    const callbackRef = useRef(onCredential);
    const [failed, setFailed] = useState(false);

    useEffect(() => { callbackRef.current = onCredential; }, [onCredential]);

    useEffect(() => {
        if (!CLIENT_ID) return undefined;
        let cancelled = false;
        loadGoogleScript()
            .then(() => {
                if (cancelled || !ref.current) return;
                window.google.accounts.id.initialize({
                    client_id: CLIENT_ID,
                    callback: (res) => callbackRef.current?.(res.credential),
                    ux_mode: 'popup',
                    auto_select: false,
                    cancel_on_tap_outside: true,
                });
                ref.current.innerHTML = '';
                window.google.accounts.id.renderButton(ref.current, {
                    type: 'standard',
                    theme: 'outline',
                    size: 'large',
                    text,               // signin_with | signup_with | continue_with
                    shape: 'rectangular',
                    logo_alignment: 'center',
                    width: Math.min(ref.current.offsetWidth || 400, 400), // Google's max is 400px
                });
            })
            .catch(() => { if (!cancelled) setFailed(true); });
        return () => { cancelled = true; };
    }, [text]);

    if (!CLIENT_ID) return null;

    return (
        <div>
            <div ref={ref} className="flex min-h-[44px] w-full justify-center" />
            {failed && <p className="mt-2 text-center text-sm text-rose-600">Google sign-in could not load. Check your internet connection.</p>}
            <div className="my-6 flex items-center gap-3 text-sm text-zinc-400">
                <span className="h-px flex-1 bg-zinc-200" />
                or use your username
                <span className="h-px flex-1 bg-zinc-200" />
            </div>
        </div>
    );
}
