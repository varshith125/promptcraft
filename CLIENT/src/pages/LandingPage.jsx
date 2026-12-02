import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useScroll, useMotionValueEvent } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { TextPlugin } from 'gsap/TextPlugin';
import { useGSAP } from '@gsap/react';
import {
    FaRobot, FaTags, FaHistory, FaLink, FaColumns, FaShieldAlt, FaArrowRight, FaArrowUp, FaStop,
    FaCheck, FaMagic, FaBolt, FaFolderOpen, FaCode, FaPenNib, FaCalculator, FaFileAlt, FaTachometerAlt,
} from 'react-icons/fa';

gsap.registerPlugin(ScrollTrigger, TextPlugin, useGSAP);

/* ------------------------------------------------------------------ data */

// The hero demo: Auto mode picks a model for each prompt, then the answer streams in.
const DEMO = [
    {
        prompt: "Fix: TypeError: Cannot read properties of undefined (reading 'map')",
        task: 'Coding', model: 'GPT-OSS 120B',
        response: 'The list is undefined on the first render. Give it a default - const items = data?.items ?? [] - then items.map(...) is always safe.',
    },
    {
        prompt: 'Write a two-line poem about monsoon rain',
        task: 'Writing', model: 'Gemini 2.5 Flash',
        response: 'Grey skies lean low and hum a song, / the dry earth drinks and dances all night long.',
    },
    {
        prompt: 'Who painted the Mona Lisa?',
        task: 'Quick answer', model: 'Qwen 3.8 27B',
        response: 'Leonardo da Vinci, painted in the early 1500s. It hangs in the Louvre in Paris.',
    },
];

const FEATURES = [
    { icon: FaMagic, title: 'Auto model routing', text: 'Leave the model on Auto and every prompt goes to the model best suited for it: coding, writing, reasoning or a quick answer.' },
    { icon: FaBolt, title: 'Streaming answers', text: 'Answers appear word by word as the AI writes them, with smooth typing and a Stop button that keeps what was written.' },
    { icon: FaColumns, title: 'Compare side by side', text: 'Ask a second model the same question, see both answers with their response times, and keep the better one.' },
    { icon: FaFileAlt, title: 'Files, folders & screenshots', text: 'Click +, drop or paste PDFs, Word files, code, a whole project folder or a screenshot. Ask follow-up questions without uploading again.' },
    { icon: FaFolderOpen, title: 'Organise & verify', text: 'Search your history, file prompts into categories, and see that nothing was changed behind your back (SHA-256 hash chain).' },
    { icon: FaShieldAlt, title: 'Secure by design', text: 'Sign in with Google or a password. JWT with rotation, rate limiting, and AI keys that never leave the server.' },
];

const ROUTES = [
    { icon: FaCode, task: 'Coding', example: '"Why does this Python function crash?"', model: 'GPT-OSS 120B', provider: 'Groq' },
    { icon: FaCalculator, task: 'Reasoning & maths', example: '"Solve 3x + 7 = 22 step by step"', model: 'GPT-OSS 120B', provider: 'Groq' },
    { icon: FaPenNib, task: 'Writing', example: '"Write a polite email to my manager"', model: 'Gemini 2.5 Flash', provider: 'Google' },
    { icon: FaFileAlt, task: 'Long text', example: '"Summarise this 3-page report…"', model: 'Gemini 2.5 Flash', provider: 'Google' },
    { icon: FaTachometerAlt, task: 'Quick answers', example: '"Who painted the Mona Lisa?"', model: 'Qwen 3.8 27B', provider: 'Groq' },
];

const STEPS = [
    { title: 'Sign in', text: 'Continue with Google or create an account in seconds. Your workspace is private.' },
    { title: 'Ask', text: 'Type a question or attach files. Auto picks the best model and the answer streams in.' },
    { title: 'Compare & keep', text: 'Not sure? Compare two models side by side and keep the better answer.' },
    { title: 'Organise & verify', text: 'File it into a category, find it later, and check your history was never altered.' },
];

const STATS = [
    { value: 3, label: 'AI providers' },
    { value: 9, label: 'Models to choose from' },
    { value: 94, label: 'Automated backend tests' },
    { value: 0, label: 'API keys exposed to the browser' },
];

const STACK = [
    ['Frontend', 'React 19, Vite, Tailwind CSS, Framer Motion, GSAP'],
    ['Backend', 'Django 5, Django REST Framework, SimpleJWT, Gunicorn'],
    ['Database', 'PostgreSQL 17 (Docker locally, managed Postgres in production)'],
    ['AI', 'Gemini, Groq and OpenRouter behind one service: Auto routing, streaming (SSE), file & folder understanding (PDF, Word, code), comparison, fallback'],
    ['Security', 'Google sign-in, JWT rotation + blacklist, rate limiting, server-side keys, hash-chained audit log'],
];

const BUILT_WITH = ['React', 'Django REST', 'PostgreSQL', 'Google Gemini', 'Groq', 'OpenRouter'];

/* ------------------------------------------------------------ components */

const Eyebrow = ({ children }) => (
    <p className="text-sm font-semibold uppercase tracking-[0.12em] text-blue-600">{children}</p>
);

const SectionHeader = ({ eyebrow, title, text, center = true }) => (
    <div className={`reveal mb-14 max-w-2xl ${center ? 'mx-auto text-center' : ''}`}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="mt-3 text-4xl font-semibold text-zinc-900 md:text-[2.6rem] md:leading-tight">{title}</h2>
        {text && <p className="mt-4 text-lg leading-relaxed text-zinc-500">{text}</p>}
    </div>
);

/* ------------------------------------------------------------------ page */

const LandingPage = () => {
    const navigate = useNavigate();
    const root = useRef(null);
    const promptRef = useRef(null);
    const answerRef = useRef(null);
    const thinkingRef = useRef(null);
    const routeRef = useRef(null);
    const routeTaskRef = useRef(null);
    const modelRef = useRef(null);
    const responseRef = useRef(null);
    const caretRef = useRef(null);
    const savedRef = useRef(null);
    const sendRef = useRef(null);
    const stopRef = useRef(null);
    const [scrolled, setScrolled] = useState(false);

    const { scrollY } = useScroll();
    useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 12));

    const startCrafting = () => navigate(localStorage.getItem('access_token') ? '/dashboard' : '/auth');
    const signUp = () => navigate('/auth?mode=signup');
    const learnMore = () => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });

    useGSAP(() => {
        // Hero entrance: calm fade + rise
        gsap.timeline({ defaults: { ease: 'power3.out' } })
            .from('.hero-in', { y: 18, opacity: 0, duration: 0.8, stagger: 0.09 })
            .from('.product-shot', { y: 40, opacity: 0, duration: 1 }, '-=0.45');

        // Demo: type the prompt -> Auto picks a model -> answer streams -> saved & verified
        const demo = gsap.timeline({ repeat: -1, delay: 1.4 });
        DEMO.forEach((ex) => {
            demo
                .set([promptRef.current, responseRef.current], { text: '' })
                .set(routeTaskRef.current, { text: ex.task })
                .set(modelRef.current, { text: ex.model })
                .set([answerRef.current, routeRef.current, savedRef.current, stopRef.current], { autoAlpha: 0 })
                .set([caretRef.current, sendRef.current], { autoAlpha: 1 })
                .to(promptRef.current, { text: ex.prompt, duration: ex.prompt.length * 0.03, ease: 'none' })
                .set(answerRef.current, { autoAlpha: 1, y: 6 })
                .to(answerRef.current, { y: 0, duration: 0.3 })
                .to(thinkingRef.current, { autoAlpha: 1, duration: 0.15 }, '<')
                .to([sendRef.current], { autoAlpha: 0, duration: 0.1 }, '<')
                .to([stopRef.current], { autoAlpha: 1, duration: 0.1 }, '<')
                .to(routeRef.current, { autoAlpha: 1, duration: 0.3 }, '+=0.35')
                .to(thinkingRef.current, { autoAlpha: 0, duration: 0.15 }, '+=0.25')
                .to(responseRef.current, { text: ex.response, duration: ex.response.length * 0.011, ease: 'none' })
                .to(caretRef.current, { autoAlpha: 0, duration: 0.1 })
                .to(stopRef.current, { autoAlpha: 0, duration: 0.1 }, '<')
                .to(sendRef.current, { autoAlpha: 1, duration: 0.1 }, '<')
                .to(savedRef.current, { autoAlpha: 1, duration: 0.35 })
                .to({}, { duration: 2.4 });
        });

        // Scroll reveals
        gsap.utils.toArray('.reveal').forEach((el) => {
            gsap.from(el, { y: 24, opacity: 0, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
        });
        ScrollTrigger.batch('.feature-card', {
            start: 'top 90%',
            once: true,
            onEnter: (batch) => gsap.from(batch, { y: 24, opacity: 0, duration: 0.7, stagger: 0.08, ease: 'power3.out' }),
        });
        ScrollTrigger.batch('.route-row', {
            start: 'top 92%',
            once: true,
            onEnter: (batch) => gsap.from(batch, { x: -16, opacity: 0, duration: 0.6, stagger: 0.07, ease: 'power3.out' }),
        });
        gsap.utils.toArray('.stat-num').forEach((el) => {
            gsap.from(el, { textContent: 0, duration: 1.4, ease: 'power2.out', snap: { textContent: 1 }, scrollTrigger: { trigger: el, start: 'top 92%', once: true } });
        });

        const t = setTimeout(() => ScrollTrigger.refresh(), 500);
        return () => clearTimeout(t);
    }, { scope: root });

    return (
        <div ref={root} className="min-h-screen bg-white text-zinc-900">
            {/* ------------------------------------------------ NAVBAR */}
            <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${scrolled ? 'border-b border-zinc-200 bg-white/85 backdrop-blur-md' : 'border-b border-transparent'}`}>
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
                    <button onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="flex items-center gap-2.5">
                        <img src="/logo.svg" alt="" className="h-8 w-8" />
                        <span className="text-lg font-semibold tracking-tight">PromptCraft</span>
                    </button>
                    <nav className="hidden items-center gap-8 md:flex">
                        {[['Features', '#features'], ['Auto routing', '#auto'], ['How it works', '#how-it-works'], ['About', '#about']].map(([label, href]) => (
                            <a key={href} href={href} className="text-[0.95rem] text-zinc-600 transition-colors hover:text-zinc-900">{label}</a>
                        ))}
                    </nav>
                    <div className="flex items-center gap-2">
                        <button onClick={() => navigate('/auth')} className="hidden rounded-lg px-4 py-2 text-[0.95rem] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 sm:block">
                            Sign in
                        </button>
                        <button onClick={signUp} className="btn-dark rounded-lg px-4 py-2 text-[0.95rem] font-medium">
                            Get started
                        </button>
                    </div>
                </div>
            </header>

            {/* ------------------------------------------------ HERO */}
            <section className="relative overflow-hidden pt-36 md:pt-44">
                <div className="dot-bg absolute inset-0 -z-0" />
                <div className="relative mx-auto max-w-4xl px-6 text-center">
                    <div className="hero-in inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3.5 py-1.5 text-sm text-zinc-600 shadow-sm">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        Gemini · Groq · OpenRouter in one workspace
                    </div>
                    <h1 className="hero-in mt-7 text-5xl font-semibold leading-[1.08] tracking-tight text-zinc-900 md:text-[4.1rem]">
                        The right AI model<br className="hidden sm:block" /> for every prompt.
                    </h1>
                    <p className="hero-in mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-zinc-500 md:text-xl">
                        PromptCraft picks the best model for each question, reads the files you attach, streams the answer
                        as it is written, and keeps a library of every prompt that worked.
                    </p>
                    <div className="hero-in mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                        <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }} onClick={startCrafting}
                            className="btn-primary group flex items-center gap-2 rounded-xl px-6 py-3.5 text-[1.02rem] font-semibold">
                            Start for free
                            <FaArrowRight className="text-sm transition-transform duration-200 group-hover:translate-x-0.5" />
                        </motion.button>
                        <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }} onClick={learnMore}
                            className="btn-outline rounded-xl px-6 py-3.5 text-[1.02rem] font-semibold">
                            See what it does
                        </motion.button>
                    </div>
                    <p className="hero-in mt-5 text-sm text-zinc-400">Free to use · Sign in with Google · Your data stays private</p>
                </div>

                {/* Product preview: a faithful mini version of the real dashboard */}
                <div className="product-shot relative mx-auto mt-16 max-w-5xl px-6 pb-4">
                    <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-[0_24px_60px_-20px_rgba(24,24,27,0.25)]">
                        <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-3">
                            <span className="h-3 w-3 rounded-full bg-zinc-300" />
                            <span className="h-3 w-3 rounded-full bg-zinc-300" />
                            <span className="h-3 w-3 rounded-full bg-zinc-300" />
                            <span className="mx-auto rounded-md border border-zinc-200 bg-white px-16 py-1 text-xs text-zinc-400">promptcraft.app/dashboard</span>
                        </div>
                        <div className="grid h-[26rem] grid-cols-[13rem_1fr] text-left max-md:grid-cols-1">
                            <aside className="border-r border-zinc-200 bg-zinc-50/80 p-4 max-md:hidden">
                                <div className="mb-5 flex items-center gap-2">
                                    <img src="/logo.svg" alt="" className="h-6 w-6" />
                                    <span className="text-sm font-semibold">PromptCraft</span>
                                </div>
                                {[[FaRobot, 'Chat', true], [FaHistory, 'History'], [FaTags, 'Categories']].map(([Icon, label, active]) => (
                                    <div key={label} className={`mb-1 flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm ${active ? 'border border-zinc-200 bg-white font-medium text-zinc-900 shadow-sm' : 'text-zinc-600'}`}>
                                        <Icon className="text-xs" /> {label}
                                    </div>
                                ))}
                                <div className="mt-5 flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[0.7rem] font-medium text-emerald-700">
                                    <FaShieldAlt className="text-[0.6rem]" /> History verified
                                </div>
                            </aside>
                            <div className="flex flex-col bg-white">
                                <div className="border-b border-zinc-200 px-6 py-3 text-sm font-semibold">Chat</div>
                                <div className="flex-1 space-y-4 overflow-hidden p-6">
                                    <div className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-[0.9rem] text-zinc-900">
                                        <span ref={promptRef} />
                                    </div>
                                    <div ref={answerRef} className="invisible flex max-w-[92%] gap-3">
                                        <img src="/logo.svg" alt="" className="mt-0.5 h-6 w-6 shrink-0 rounded-md" />
                                        <div className="min-w-0">
                                            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                                                <span className="rounded-md border border-zinc-200 px-1.5 py-0.5 font-medium text-zinc-700"><span ref={modelRef} /></span>
                                                <span ref={routeRef} className="invisible inline-flex items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-700">
                                                    <FaMagic className="text-[0.6rem]" /> Auto · <span ref={routeTaskRef} />
                                                </span>
                                                <span ref={savedRef} className="invisible inline-flex items-center gap-1 text-emerald-700">
                                                    <FaCheck className="text-[0.6rem]" /> Saved
                                                </span>
                                            </div>
                                            <div ref={thinkingRef} className="invisible flex gap-1.5 py-1"><span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" /></div>
                                            <p className="text-[0.9rem] leading-relaxed text-zinc-700">
                                                <span ref={responseRef} /><span ref={caretRef} className="caret !bg-zinc-900" />
                                            </p>
                                        </div>
                                    </div>
                                </div>
                                <div className="p-4">
                                    <div className="rounded-2xl border border-zinc-200 p-2 shadow-[0_10px_30px_-16px_rgba(9,9,11,0.2)]">
                                        <p className="px-2 pb-1 pt-1 text-sm text-zinc-400">Message PromptCraft…</p>
                                        <div className="flex items-center gap-2">
                                            <span className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-zinc-700"><FaMagic className="text-[0.65rem]" /> Auto ▾</span>
                                            <span className="relative ml-auto h-8 w-8">
                                                <span ref={sendRef} className="absolute inset-0 flex items-center justify-center rounded-full bg-zinc-900 text-white"><FaArrowUp className="text-xs" /></span>
                                                <span ref={stopRef} className="invisible absolute inset-0 flex items-center justify-center rounded-full bg-zinc-900 text-white"><FaStop className="text-[0.6rem]" /></span>
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* ------------------------------------------------ BUILT WITH */}
            <section className="border-y border-zinc-100 bg-white py-10">
                <div className="mx-auto max-w-6xl px-6">
                    <p className="reveal text-center text-sm text-zinc-400">Built with a modern, production-style stack</p>
                    <div className="reveal mt-5 flex flex-wrap items-center justify-center gap-x-10 gap-y-3">
                        {BUILT_WITH.map((t) => <span key={t} className="text-lg font-semibold tracking-tight text-zinc-400">{t}</span>)}
                    </div>
                </div>
            </section>

            {/* ------------------------------------------------ FEATURES */}
            <section id="features" className="scroll-mt-16 py-24 md:py-28">
                <div className="mx-auto max-w-6xl px-6">
                    <SectionHeader eyebrow="Features" title="Everything an AI power user needs"
                        text="Ask any model, get answers in real time, and never lose a prompt that worked." />
                    <div className="grid overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 md:grid-cols-2 lg:grid-cols-3" style={{ gap: '1px' }}>
                        {FEATURES.map((f) => (
                            <div key={f.title} className="feature-card group bg-white p-8 transition-colors duration-300 hover:bg-zinc-50">
                                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 shadow-sm transition-colors duration-300 group-hover:border-blue-200 group-hover:text-blue-600">
                                    <f.icon />
                                </div>
                                <h3 className="mt-5 text-lg font-semibold text-zinc-900">{f.title}</h3>
                                <p className="mt-2 leading-relaxed text-zinc-500">{f.text}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ------------------------------------------------ AUTO ROUTING */}
            <section id="auto" className="scroll-mt-16 bg-zinc-50 py-24 md:py-28">
                <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 lg:grid-cols-[1fr_1.15fr]">
                    <div className="reveal">
                        <Eyebrow>Auto routing</Eyebrow>
                        <h2 className="mt-3 text-4xl font-semibold leading-tight md:text-[2.6rem]">You ask. Auto picks the model.</h2>
                        <p className="mt-6 text-lg leading-relaxed text-zinc-600">
                            Different models are good at different things. Leave the model picker on <strong className="font-semibold text-zinc-900">Auto</strong>
                            {' '}and PromptCraft reads your prompt, works out the kind of task and sends it to the model that handles it best.
                        </p>
                        <ul className="mt-8 space-y-3">
                            {['Instant: the choice is made on the server in microseconds', 'Explained: every answer shows which task was detected', 'Resilient: if a provider is busy, another one answers'].map((t) => (
                                <li key={t} className="flex items-start gap-3 text-zinc-700">
                                    <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600"><FaCheck className="text-[0.6rem]" /></span>
                                    {t}
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div className="card overflow-hidden">
                        <div className="grid grid-cols-[1fr_auto] border-b border-zinc-200 bg-white px-6 py-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                            <span>Your prompt</span><span>Auto sends it to</span>
                        </div>
                        <div className="divide-y divide-zinc-100 bg-white">
                            {ROUTES.map((r) => (
                                <div key={r.task} className="route-row grid grid-cols-[1fr_auto] items-center gap-4 px-6 py-4 transition-colors hover:bg-zinc-50">
                                    <div className="flex min-w-0 items-center gap-3">
                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600"><r.icon className="text-sm" /></span>
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-zinc-900">{r.task}</p>
                                            <p className="truncate text-sm text-zinc-500">{r.example}</p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-sm font-medium text-zinc-900">{r.model}</p>
                                        <p className="text-xs text-zinc-400">{r.provider}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* ------------------------------------------------ HOW IT WORKS */}
            <section id="how-it-works" className="scroll-mt-16 py-24 md:py-28">
                <div className="mx-auto max-w-6xl px-6">
                    <SectionHeader eyebrow="How it works" title="From question to a library you can trust" />
                    <div className="grid gap-6 md:grid-cols-4">
                        {STEPS.map((s, i) => (
                            <div key={s.title} className="reveal">
                                <div className="flex items-center gap-3">
                                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-300 bg-white text-sm font-semibold text-zinc-700">{i + 1}</span>
                                    {i < STEPS.length - 1 && <span className="hidden h-px flex-1 bg-zinc-300 md:block" />}
                                </div>
                                <h3 className="mt-5 text-lg font-semibold">{s.title}</h3>
                                <p className="mt-2 leading-relaxed text-zinc-500">{s.text}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ------------------------------------------------ ABOUT */}
            <section id="about" className="scroll-mt-16 bg-zinc-50 py-24 md:py-28">
                <div className="mx-auto grid max-w-6xl gap-14 px-6 lg:grid-cols-2">
                    <div className="reveal">
                        <Eyebrow>About this project</Eyebrow>
                        <h2 className="mt-3 text-4xl font-semibold leading-tight md:text-[2.6rem]">Why PromptCraft exists</h2>
                        <p className="mt-6 text-lg leading-relaxed text-zinc-600">
                            People who use AI every day jump between models, write prompts that work really well, then lose
                            them in long chat histories.
                        </p>
                        <p className="mt-4 text-lg leading-relaxed text-zinc-600">
                            PromptCraft puts several AI providers behind one clean workspace. It routes each prompt to a suitable
                            model, streams the answer, lets you compare models, and turns every conversation into a searchable,
                            tamper-evident library.
                        </p>
                        <ul className="mt-8 space-y-3">
                            {['Full-stack: React frontend, Django REST API, PostgreSQL', 'Real-time streaming with Server-Sent Events', 'Security first: Google sign-in, JWT rotation, hash-chained audit log'].map((t) => (
                                <li key={t} className="flex items-start gap-3 text-zinc-700">
                                    <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600"><FaCheck className="text-[0.6rem]" /></span>
                                    {t}
                                </li>
                            ))}
                        </ul>
                    </div>

                    <div className="reveal card overflow-hidden">
                        <div className="border-b border-zinc-200 bg-white px-6 py-4">
                            <p className="font-semibold">Architecture & tech stack</p>
                            <p className="text-sm text-zinc-500">React SPA → Django REST API → PostgreSQL · Gemini · Groq · OpenRouter</p>
                        </div>
                        <dl className="divide-y divide-zinc-100 bg-white">
                            {STACK.map(([k, v]) => (
                                <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-4 px-6 py-4 transition-colors hover:bg-zinc-50">
                                    <dt className="text-sm font-semibold text-zinc-900">{k}</dt>
                                    <dd className="text-sm leading-relaxed text-zinc-600">{v}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>
                </div>

                <div className="mt-20 px-6">
                    <div className="reveal mx-auto grid max-w-6xl grid-cols-2 gap-px overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 md:grid-cols-4">
                        {STATS.map((s) => (
                            <div key={s.label} className="bg-white p-8 text-center">
                                <div className="text-4xl font-semibold tracking-tight text-zinc-900"><span className="stat-num">{s.value}</span></div>
                                <p className="mt-2 text-sm text-zinc-500">{s.label}</p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* ------------------------------------------------ CTA */}
            <section className="px-6 py-24">
                <div className="reveal mx-auto max-w-6xl rounded-3xl bg-zinc-900 px-8 py-16 text-center md:px-16">
                    <h2 className="text-3xl font-semibold text-white md:text-4xl">Ask better. Keep what works.</h2>
                    <p className="mx-auto mt-4 max-w-xl text-lg text-zinc-400">Sign in with Google and start chatting with the right model in seconds.</p>
                    <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
                        <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }} onClick={signUp} className="rounded-xl bg-white px-6 py-3.5 font-semibold text-zinc-900 transition-colors hover:bg-zinc-100">
                            Create free account
                        </motion.button>
                        <motion.button whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }} onClick={() => navigate('/auth')} className="rounded-xl border border-zinc-700 px-6 py-3.5 font-semibold text-white transition-colors hover:bg-zinc-800">
                            Sign in
                        </motion.button>
                    </div>
                </div>
            </section>

            {/* ------------------------------------------------ FOOTER */}
            <footer className="border-t border-zinc-200 py-10">
                <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-sm md:flex-row">
                    <div className="flex items-center gap-2">
                        <img src="/logo.svg" alt="" className="h-6 w-6" />
                        <span className="font-semibold">PromptCraft</span>
                    </div>
                    <p className="text-zinc-500">One workspace for Gemini, Groq and OpenRouter, built with React and Django.</p>
                    <p className="text-zinc-400">&copy; {new Date().getFullYear()} PromptCraft</p>
                </div>
            </footer>
        </div>
    );
};

export default LandingPage;
