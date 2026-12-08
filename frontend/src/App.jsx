import { useState } from 'react';
import { signIn, signOut } from './auth.js';
import BookList from './BookList.jsx';
import BookDetail from './BookDetail.jsx';

export default function App({ account }) {
  const [selected, setSelected] = useState(null);

  if (!account) {
    return (
      <main className="center">
        <h1>📚 Book Tracker</h1>
        <p>Track your reading progress and save the passages you love.</p>
        <button className="primary" onClick={signIn}>Sign in with Microsoft</button>
      </main>
    );
  }

  return (
    <>
      <header>
        <h1 onClick={() => setSelected(null)}>📚 Book Tracker</h1>
        <span>
          {account.name} <button onClick={signOut}>Sign out</button>
        </span>
      </header>
      <main>
        {selected ? (
          <BookDetail book={selected} onBack={() => setSelected(null)} onChange={setSelected} />
        ) : (
          <BookList onOpen={setSelected} />
        )}
      </main>
    </>
  );
}
