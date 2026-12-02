import { useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { uid } from '../../lib/format';

const MAX_FILES = 200;
const MAX_BYTES = 10 * 1024 * 1024;   // same limits as BACKEND/server/services/files.py
const MAX_IMAGE_SIDE = 2000;          // screenshots stay sharp, photos get much smaller
const BATCH = 25;                     // files per /files/extract/ request
const IGNORED_DIRS = new Set(['node_modules', '.git', '__pycache__', 'dist', 'build', '.venv', 'venv', '.next', '.idea', '.vscode']);

const isIgnored = (path) => path.split('/').slice(0, -1).some((part) => IGNORED_DIRS.has(part));
const isImage = (file) => /^image\/(png|jpe?g|webp|gif)$/i.test(file.type);

/** Resize big images in the browser before uploading (faster upload, smaller database). */
async function shrinkImage(file) {
    if (!isImage(file) || file.type === 'image/gif') return file;
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) return file;
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // PNG keeps screenshots' text crisp; large ones become JPEG
    const type = file.type === 'image/png' && file.size < 4 * 1024 * 1024 ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.88));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, type === 'image/jpeg' ? '.jpg' : '.png'), { type }) : file;
}

/** Walk a dropped folder (drag & drop gives FileSystemEntry objects). */
async function filesFromEntry(entry, prefix = '') {
    if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        return [{ file, path: prefix + file.name }];
    }
    if (!entry.isDirectory || IGNORED_DIRS.has(entry.name)) return [];
    const reader = entry.createReader();
    const children = [];
    for (;;) { // readEntries returns at most ~100 entries per call
        const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        if (!batch.length) break;
        children.push(...batch);
    }
    const nested = await Promise.all(children.map((c) => filesFromEntry(c, `${prefix}${entry.name}/`)));
    return nested.flat();
}

/**
 * Files attached to the message being written (the "+" button, drag & drop or paste).
 * Each file is uploaded to /files/extract/, which reads it and keeps it on the server;
 * the chat then refers to it by id.
 *
 * item: { id, serverId, name (path), kind: 'text'|'image', size, preview (images),
 *         status: 'reading'|'ready'|'error', chars, truncated, error }
 */
export default function useAttachments() {
    const [items, setItems] = useState([]);

    const patch = (id, changes) => setItems((list) => list.map((it) => (it.id === id ? { ...it, ...changes } : it)));

    const extract = async (batch) => {
        const form = new FormData();
        batch.forEach(({ file, item }) => {
            form.append('files', file);
            form.append('paths', item.name);
        });
        try {
            const { data } = await api.post('/files/extract/', form, { timeout: 120000 });
            data.files.forEach((result, i) => {
                const { item } = batch[i];
                patch(item.id, result.error
                    ? { status: 'error', error: result.error }
                    : { status: 'ready', serverId: result.id, kind: result.kind, chars: result.chars, truncated: result.truncated });
            });
        } catch (err) {
            const message = err.response?.data?.error || 'Could not read the file.';
            batch.forEach(({ item }) => patch(item.id, { status: 'error', error: message }));
        }
    };

    /** entries: [{file, path}] */
    const addEntries = async (entries) => {
        const wanted = entries.filter(({ path }) => !isIgnored(path));
        const skipped = entries.length - wanted.length;
        const room = MAX_FILES - items.length;
        if (wanted.length > room) {
            toast.error(`You can attach up to ${MAX_FILES} files. Only the first ${Math.max(room, 0)} were added.`);
            wanted.splice(Math.max(room, 0));
        }
        const prepared = await Promise.all(wanted.map(async ({ file, path }) => {
            const ready = await shrinkImage(file);
            const item = {
                id: uid(), name: path, size: ready.size, status: 'reading',
                kind: isImage(ready) ? 'image' : 'text',
                preview: isImage(ready) ? URL.createObjectURL(ready) : null,
            };
            if (ready.size > MAX_BYTES) Object.assign(item, { status: 'error', error: 'File is larger than 10 MB.' });
            return { file: ready, item };
        }));
        setItems((list) => [...list, ...prepared.map((p) => p.item)]);

        const toRead = prepared.filter((p) => p.item.status === 'reading');
        for (let i = 0; i < toRead.length; i += BATCH) {
            await extract(toRead.slice(i, i + BATCH)); // batches one after another: friendlier to the rate limit
        }
        if (skipped) toast(`Skipped ${skipped} file(s) from node_modules, .git, build folders`, { icon: 'ℹ️' });
    };

    /** From <input type="file">, <input webkitdirectory> or a paste. */
    const addFileList = (fileList) =>
        addEntries([...fileList].map((file) => ({
            file,
            path: file.webkitRelativePath || (file.name === 'image.png' ? `screenshot-${new Date().toISOString().slice(11, 19).replaceAll(':', '')}.png` : file.name),
        })));

    /** From a drag & drop event (supports dropped folders). */
    const addDataTransfer = async (dataTransfer) => {
        const entries = [...(dataTransfer.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
        if (entries.length) {
            const nested = await Promise.all(entries.map((e) => filesFromEntry(e)));
            return addEntries(nested.flat());
        }
        return addFileList(dataTransfer.files);
    };

    const remove = (id) => setItems((list) => list.filter((it) => it.id !== id));
    const clear = () => setItems([]);

    /** What a chat message keeps about each file (the server has the content). */
    const ready = items.filter((it) => it.status === 'ready')
        .map(({ serverId, name, kind, chars, size, preview }) => ({ id: serverId, name, kind, chars, size, preview }));
    const reading = items.some((it) => it.status === 'reading');

    return { items, ready, reading, addFileList, addDataTransfer, remove, clear };
}
