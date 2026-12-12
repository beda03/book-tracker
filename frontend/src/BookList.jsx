import { useEffect, useState } from 'react';
import { api } from './api.js';
import { track } from './analytics.js';
import Bookshelf from './Bookshelf.jsx';
import BookDetail from './BookDetail.jsx';

const empty = { title: '', author: '', totalPages: '' };

export default function BookList() {
  const [books, setBooks] = useState(null);
  const [selected, setSelected] = useState(null);
  const [adding, setAdding] = useState(false);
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
      setAdding(false);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  function changed(book) {
    setSelected(book);
    setBooks((list) => list.map((b) => (b.id === book.id ? book : b)));
  }

  const count = books?.length ?? 0;

  return (
    <>
      <section className="hero">
        <h1>Bedi&apos;s Library</h1>
        <p>Stories, notes, and the pages worth keeping</p>
      </section>

      <div className="shelf-actions">
        <button className={`pill${adding ? ' active' : ''}`} onClick={() => setAdding((a) => !a)}>
          {adding ? 'Never mind' : '+ Put a new book on the shelf'}
        </button>
        {books && <span className="muted">{count} {count === 1 ? 'book' : 'books'} · click one and it will be brought to you</span>}
      </div>

      {adding && (
        <form className="paper add-book" onSubmit={add}>
          <label>
            Title
            <input required autoFocus value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label>
            Author
            <input required value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
          </label>
          <label className="narrow">
            Pages
            <input type="number" min="1" required value={form.totalPages} onChange={(e) => setForm({ ...form, totalPages: e.target.value })} />
          </label>
          <button className="pill primary">Shelve it</button>
        </form>
      )}
      {error && <p className="error center-text">{error}</p>}

      <Bookshelf
        books={books ?? []}
        onOpen={setSelected}
        openId={selected?.id}
        emptyHint={books ? 'Your shelves are waiting for their first book.' : 'Dusting off the shelves…'}
      />

      {selected && (
        <BookDetail
          key={selected.id}
          book={selected}
          onClose={() => setSelected(null)}
          onChange={changed}
          onDeleted={() => {
            setSelected(null);
            load();
          }}
        />
      )}
    </>
  );
}
