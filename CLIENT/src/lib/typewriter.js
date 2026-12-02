/**
 * Calm "typing" for streamed AI answers (the Gemini / ChatGPT effect).
 *
 * AI providers send text in uneven bursts - sometimes a whole paragraph at once,
 * then a pause. Showing each burst as it arrives makes the text jump. Instead we
 * keep what has arrived in a buffer and reveal it on every animation frame, always
 * ending on a whole word so words can fade in one by one (see rehypeWords.js).
 *
 * Speed is based on real time (not frames), so it's the same on 60 Hz and 144 Hz screens:
 *
 *   speed = clamp(backlog / CATCH_UP_SECONDS, MIN_SPEED, maxSpeed)   characters per second
 *
 * The pace is deliberately moderate - easy to follow as it appears (~70-300 chars/s,
 * about 15-60 words per second). Only when a very long answer has piled up does it
 * allow a faster pace, so you are never kept waiting for long.
 */
const MIN_SPEED = 70;          // characters per second at the calmest
const MAX_SPEED = 300;         // characters per second normally (~60 words/s)
const BIG_BACKLOG = 2500;      // characters waiting: above this, allow...
const MAX_SPEED_BIG = 550;     // ...a faster pace so long answers don't lag behind
const CATCH_UP_SECONDS = 1.0;  // aim to clear what's waiting in about a second
const FINISH_SECONDS = 0.7;    // after the stream ends, glide through the rest
const MAX_WORD = 18;           // longer "words" (URLs, code) may appear in pieces
const MAX_FRAME_GAP = 0.1;     // seconds; a background tab doesn't dump everything at once

export function createTypewriter(onUpdate) {
    let target = '';
    let position = 0;      // fractional reveal position
    let shown = 0;         // characters on screen (always at a word boundary)
    let frame = null;
    let lastTime = null;
    let finished = false;
    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });

    /** Show only whole words: cut back to the last space at or before `end`. */
    const toWordBoundary = (end) => {
        if (end >= target.length) return target.length;
        for (let i = end; i > shown; i -= 1) {
            if (/\s/.test(target[i])) return i;
        }
        return end - shown > MAX_WORD ? end : shown;
    };

    const tick = (now) => {
        frame = null;
        const dt = lastTime === null ? 1 / 60 : Math.min(MAX_FRAME_GAP, (now - lastTime) / 1000);
        lastTime = now;

        const backlog = target.length - position;
        if (backlog > 0) {
            const maxSpeed = backlog > BIG_BACKLOG ? MAX_SPEED_BIG : MAX_SPEED;
            const wanted = backlog / (finished ? FINISH_SECONDS : CATCH_UP_SECONDS);
            position = Math.min(target.length, position + Math.min(maxSpeed, Math.max(MIN_SPEED, wanted)) * dt);
            const end = toWordBoundary(Math.floor(position));
            if (end > shown) {
                shown = end;
                onUpdate(target.slice(0, shown));
            }
        }
        if (shown < target.length) frame = requestAnimationFrame(tick);
        else {
            lastTime = null; // pause: the next burst starts timing fresh
            if (finished) resolveDone();
        }
    };

    const schedule = () => { if (!frame) frame = requestAnimationFrame(tick); };

    return {
        /** Add text that just arrived from the AI. */
        push(text) {
            target += text;
            schedule();
        },
        /** The stream ended: glide through the rest. Resolves when everything is shown. */
        finish() {
            finished = true;
            if (shown >= target.length) resolveDone();
            else schedule();
            return done;
        },
        /** Stop right where the reader is (Stop button). Returns the text on screen. */
        stop() {
            if (frame) cancelAnimationFrame(frame);
            frame = null;
            resolveDone();
            return target.slice(0, shown);
        },
        get received() { return target; },
    };
}
