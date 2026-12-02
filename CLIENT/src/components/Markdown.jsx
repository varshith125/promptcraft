import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeWords from '../lib/rehypeWords';

const LINK = { a: (props) => <a {...props} target="_blank" rel="noreferrer" /> };

/**
 * AI answers are Markdown (**bold**, bullets, headings, tables, code).
 * `streaming` = the answer is still being written: words fade in one by one.
 */
export default function Markdown({ children, className = '', streaming = false }) {
    return (
        <div className={`md ${streaming ? 'streaming' : ''} ${className}`}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={streaming ? [rehypeWords] : []} components={LINK}>
                {children || ''}
            </ReactMarkdown>
        </div>
    );
}
