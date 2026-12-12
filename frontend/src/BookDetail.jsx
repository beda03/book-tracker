import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { track } from './analytics.js';
import { Progress } from './BookList.jsx';

const MAX_BYTES = 5 * 1024 * 1024; // same limit is enforced by the Lambda

export default function BookDetail({ book, onBack, onChange }) {
  const [page, setPage] = useState(book.currentPage);
  const [quotes, setQuotes] = useState([]);
  const [quotePage, setQuotePage] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef();

  const loadQuotes = () => api.listQuotes(book.id).then(setQuotes).catch((e) => setError(e.message));
  useEffect(() => { loadQuotes(); }, [book.id]);

  // While the Lambda is still processing, refresh every 3 s
  useEffect(() => {
    if (!quotes.some((q) => q.status === 'processing')) return undefined;
    const t = setTimeout(loadQuotes, 3000);
    return () => clearTimeout(t);
  }, [quotes]);

  async function saveProgress(e) {
    e.preventDefault();
    try {
      const updated = await api.updateBook(book.id, { currentPage: Number(page) });
      track('update_progress', { percent: Math.round((updated.currentPage / updated.totalPages) * 100) });
      onChange(updated);
    } catch (err) {
      setError(err.message);
    }
  }

  async function upload(e) {
    e.preventDefault();
    const file = fileRef.current.files[0];
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) return setError('Only JPG or PNG images.');
    if (file.size > MAX_BYTES) return setError('Image must be smaller than 5 MB.');
    setBusy(true);
    try {
      await api.uploadQuote(book.id, file, Number(quotePage), quoteText.trim());
      track('upload_quote', { book_title: book.title, file_kb: Math.round(file.size / 1024) });
      fileRef.current.value = '';
      setQuotePage('');
      setQuoteText('');
      await loadQuotes();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirm(`Delete "${book.title}" and its quotes?`)) return;
    await api.deleteBook(book.id);
    onBack();
  }

  return (
    <>
      <button onClick={onBack}>← Back</button>
      <section className="card">
        <h2>{book.title}</h2>
        <p className="muted">{book.author} · {book.totalPages} pages · {book.status}</p>
        <Progress book={book} />
        <form className="row" onSubmit={saveProgress}>
          <label>
            Current page
            <input type="number" min="0" max={book.totalPages} value={page} onChange={(e) => setPage(e.target.value)} />
          </label>
          <button className="primary">Save progress</button>
          <button type="button" className="danger" onClick={remove}>Delete book</button>
        </form>
      </section>

      <section className="card">
        <h3>Save a passage</h3>
        <p className="muted">Take a photo of the page and type the lines you liked. The photo is checked and a thumbnail is generated automatically (AWS Lambda).</p>
        <form className="row" onSubmit={upload}>
          <textarea placeholder="The passage you liked (optional)" maxLength={2000} value={quoteText} onChange={(e) => setQuoteText(e.target.value)} />
          <input type="file" accept="image/jpeg,image/png" ref={fileRef} required />
          <input type="number" min="1" placeholder="Page (optional)" value={quotePage} onChange={(e) => setQuotePage(e.target.value)} />
          <button className="primary" disabled={busy}>{busy ? 'Uploading…' : 'Upload'}</button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      <ul className="quotes">
        {quotes.map((q) => (
          <li key={q.id} className="card">
            {q.thumbnailUrl ? (
              <a href={q.imageUrl} target="_blank" rel="noreferrer" title="Open full photo">
                <img src={q.thumbnailUrl} alt="page thumbnail" />
              </a>
            ) : (
              <div className="placeholder">{q.status === 'failed' ? 'Invalid image' : 'Generating thumbnail…'}</div>
            )}
            <div>
              {q.page && <span className="muted">p. {q.page} · </span>}
              <span className={`badge ${q.status}`}>{q.status}</span>
              {q.width && <span className="muted"> · {q.width}×{q.height}px</span>}
              {q.text && <blockquote>{q.text}</blockquote>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
