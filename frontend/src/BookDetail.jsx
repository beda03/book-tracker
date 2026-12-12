import { useEffect, useState } from 'react';
import { api } from './api.js';
import { track } from './analytics.js';
import { bookColor, percent } from './Bookshelf.jsx';
import NotesBook from './NotesBook.jsx';

export default function BookDetail({ book, onClose, onChange, onDeleted }) {
  const [page, setPage] = useState(book.currentPage);
  const [quotes, setQuotes] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const loadQuotes = () => api.listQuotes(book.id).then(setQuotes).catch((e) => setError(e.message));
  useEffect(() => { loadQuotes(); }, [book.id]);

  // While the Lambda is still processing, refresh every 3 s
  useEffect(() => {
    if (!quotes?.some((q) => q.status === 'processing')) return undefined;
    const t = setTimeout(loadQuotes, 3000);
    return () => clearTimeout(t);
  }, [quotes]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
    };
  }, [onClose]);

  async function saveProgress(e) {
    e.preventDefault();
    setError('');
    try {
      const updated = await api.updateBook(book.id, { currentPage: Number(page) });
      track('update_progress', { percent: Math.round((updated.currentPage / updated.totalPages) * 100) });
      onChange(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 1600);
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove() {
    if (!confirm(`Delete "${book.title}" and its quotes?`)) return;
    try {
      await api.deleteBook(book.id);
      onDeleted();
    } catch (err) {
      setError(err.message);
    }
  }

  const pct = percent(book);

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <article className="book-card" style={{ '--c': bookColor(book) }} role="dialog" aria-modal="true" aria-label={book.title}>
        <button className="close" onClick={onClose} aria-label="Put the book back">×</button>

        <header className="card-head">
          <div className="card-title">
            <p className="eyebrow">{book.author}</p>
            <h2>{book.title}</h2>
            <p className="muted">
              {book.totalPages} pages · <span className={`badge ${book.status}`}>{book.status}</span>
            </p>
          </div>

          <form className="bookmark" onSubmit={saveProgress}>
            <div className="ribbon-track" title={`${book.currentPage}/${book.totalPages}`}>
              <div className="fill" style={{ width: `${pct}%` }} />
              <span className="ribbon-mark" style={{ left: `${pct}%` }} />
              <span className="pct">{pct}%</span>
            </div>
            <div className="bookmark-row">
              <label>
                I&apos;m on page
                <input type="number" min="0" max={book.totalPages} value={page} onChange={(e) => setPage(e.target.value)} />
                of {book.totalPages}
              </label>
              <button className="pill small primary">{saved ? 'Saved ✓' : 'Move bookmark'}</button>
            </div>
          </form>
        </header>

        {error && <p className="error center-text">{error}</p>}

        <NotesBook book={book} quotes={quotes} onUploaded={loadQuotes} />

        <footer className="card-foot">
          <button className="link danger" onClick={remove}>Remove this book from the shelf</button>
        </footer>
      </article>
    </div>
  );
}
