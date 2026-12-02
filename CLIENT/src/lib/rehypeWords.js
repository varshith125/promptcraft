/**
 * rehype plugin: wrap every word of the rendered Markdown in <span class="w">.
 *
 * Used only while an answer is streaming. React keeps the spans that are already
 * on screen, so only newly revealed words mount - and the CSS animation on `.w`
 * makes each of them fade in once (the Gemini look). Code blocks are left as-is.
 */
export default function rehypeWords() {
    return (tree) => {
        const visit = (node, inCode) => {
            if (!node.children) return;
            const code = inCode || node.tagName === 'pre' || node.tagName === 'code';
            const children = [];
            for (const child of node.children) {
                if (child.type !== 'text' || code) {
                    visit(child, code);
                    children.push(child);
                    continue;
                }
                for (const part of child.value.split(/(\s+)/)) {
                    if (!part) continue;
                    children.push(/^\s+$/.test(part)
                        ? { type: 'text', value: part }
                        : { type: 'element', tagName: 'span', properties: { className: ['w'] }, children: [{ type: 'text', value: part }] });
                }
            }
            node.children = children;
        };
        visit(tree, false);
    };
}
