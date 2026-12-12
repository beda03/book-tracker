import { signIn, signOut } from './auth.js';
import BookList from './BookList.jsx';
import Bookshelf from './Bookshelf.jsx';

// Dust motes drifting in the warm light (fixed positions, so no re-render noise).
const MOTES = Array.from({ length: 18 }, (_, i) => ({
  '--x': `${(i * 37 + 11) % 100}vw`,
  '--y': `${(i * 53 + 17) % 90}vh`,
  '--s': `${2 + (i % 3)}px`,
  '--d': `${9 + (i % 5) * 2}s`,
  '--delay': `${-(i * 1.7) % 12}s`,
  '--dx': `${((i % 4) - 1.5) * 24}px`,
}));

function Ambience() {
  return (
    <div className="ambience" aria-hidden="true">
      <div className="beam" />
      {MOTES.map((style, i) => <span key={i} className="mote" style={style} />)}
    </div>
  );
}

export default function App({ account }) {
  if (!account) {
    return (
      <>
        <Ambience />
        <main className="welcome">
          <section className="hero">
            <h1>Bedi&apos;s Library</h1>
            <p>Track your reading and keep the passages you love</p>
          </section>
          <Bookshelf books={[]} minShelves={2} onOpen={() => {}} />
          <div className="center-text">
            <button className="pill primary big" onClick={signIn}>Sign in with Microsoft</button>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Ambience />
      <header className="topbar">
        <span className="brand">Book Tracker</span>
        <span className="who">
          {account.name}
          <button className="link" onClick={signOut}>Sign out</button>
        </span>
      </header>
      <main>
        <BookList />
      </main>
      <Footer />
    </>
  );
}

function Footer() {
  return <footer className="site-foot">© {new Date().getFullYear()} Book Tracker · stories, notes &amp; pages</footer>;
}
