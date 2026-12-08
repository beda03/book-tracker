import { useEffect, useState } from 'react';
import { api } from './api.js';
import { track } from './analytics.js';

const empty = { title: '', author: '', totalPages: '' };

export default function BookList({ onOpen }) {
  const [books, setBooks] = useState(null);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');

  const load = () => api.listBooks().then(setBooks).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  async function add(e) {
    e.preventDefault();
    setError('');
    try {
      const book = await api.addBook({ ...form, totalPages: Number(form.totalPages), status: 'reading' });
      track('add_book', { book_title: book.title, total_pages: book.totalPages });
      setForm(empty);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <form className="card add" onSubmit={add}>
        <h2>Add a book</h2>
        <input placeholder="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input placeholder="Author" required value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
        <input placeholder="Pages" type="number" min="1" required value={form.totalPages} onChange={(e) => setForm({ ...form, totalPages: e.target.value })} />
        <button className="primary">Add</button>
      </form>
      {error && <p className="error">{error}</p>}
      {!books ? (
        <p>Loading…</p>
      ) : books.length === 0 ? (
        <p>No books yet — add your first one above.</p>
      ) : (
        <ul className="books">
          {books.map((b) => (
            <li key={b.id} className="card" onClick={() => onOpen(b)}>
              <strong>{b.title}</strong>
              <span className="muted">{b.author}</span>
              <Progress book={b} />
              <span className={`badge ${b.status}`}>{b.status}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Progress({ book }) {
  const pct = Math.round((book.currentPage / book.totalPages) * 100);
  return (
    <div className="progress" title={`${book.currentPage}/${book.totalPages}`}>
      <div style={{ width: `${pct}%` }} />
      <span>{pct}%</span>
    </div>
  );
}
