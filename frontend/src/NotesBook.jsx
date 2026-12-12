import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { track } from './analytics.js';
import { hash } from './Bookshelf.jsx';
import Character from './Character.jsx';
import { Walker, prefersReducedMotion, wait } from './walker.js';

const MAX_BYTES = 5 * 1024 * 1024; // same limit is enforced by the Lambda
const FLIP_MS = 750;

const byPage = (a, b) =>
  (a.page ?? Infinity) - (b.page ?? Infinity) || String(a.createdAt).localeCompare(String(b.createdAt));

/** The passages saved for a book, laid out as the pages of an open notebook. */
export default function NotesBook({ book, quotes, onUploaded }) {
  const notes = useMemo(() => [...(quotes ?? [])].sort(byPage), [quotes]);
  const pages = useMemo(() => {
    const p = [{ kind: 'title' }, ...notes.map((q) => ({ kind: 'note', q })), { kind: 'new' }];
    if (p.length % 2) p.push({ kind: 'end' });
    return p;
  }, [notes]);
  const spreads = pages.length / 2;

  const [spread, setSpread] = useState(0);
  const [flip, setFlip] = useState(0); // 1 = turning forward, -1 = back
  const [draft, setDraft] = useState({ page: '', text: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const jumpToNewest = useRef(false);

  const stageRef = useRef(null);
  const deskRef = useRef(null);
  const charRef = useRef(null);
  const walker = useRef(null);
  const tracks = useRef([]);

  const current = Math.min(spread, spreads - 1);

  // After an upload, open the notebook where the new page landed.
  useEffect(() => {
    if (!jumpToNewest.current || !quotes?.length) return;
    jumpToNewest.current = false;
    const newest = [...quotes].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    const at = pages.findIndex((p) => p.q?.id === newest.id);
    if (at >= 0) setSpread(Math.floor(at / 2));
  }, [quotes, pages]);

  useLayoutEffect(() => {
    const measure = () => {
      const s = stageRef.current.getBoundingClientRect();
      const d = deskRef.current.getBoundingClientRect();
      tracks.current = [{ y: d.top - s.top + 5, x0: d.left - s.left + 24, x1: d.right - s.left - 24 }];
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, []);

  // In the notebook the little reader ignores the pointer and reads along:
  // strolls under a page, looks up at it, nods, ponders, moves to the next.
  const turning = useRef(false);
  useEffect(() => {
    const w = new Walker(charRef.current, { tracks: () => tracks.current, speed: 60 });
    walker.current = w;
    w.busy = true;
    w.start();
    let alive = true;
    const t = tracks.current[0];
    const rand = (a, b) => a + Math.random() * (b - a);

    (async () => {
      if (prefersReducedMotion()) w.place(0, t.x0 + 60);
      else {
        // Arrive by paraglider, drifting down onto the desk.
        w.x = t.x1 - 30;
        w.y = 20;
        w.render();
        await w.glideTo(0, (t.x0 + t.x1) / 2 - 80, { x: t.x1 - 30, y: 20 });
      }
      while (alive) {
        if (turning.current) {
          await wait(200);
          continue;
        }
        const tr = tracks.current[0];
        const mid = (tr.x0 + tr.x1) / 2;
        const goLeft = w.x > mid; // read the other page next
        const x = goLeft ? rand(tr.x0 + 70, mid - 70) : rand(mid + 70, tr.x1 - 70);
        await w.walkTo(x);
        if (!alive || turning.current) continue;
        w.face(x < mid ? 1 : -1);
        await w.act('gaze', rand(3, 5));
        if (!alive || turning.current) continue;
        await w.act(Math.random() < 0.5 ? 'nod' : 'think', rand(1.4, 2.2));
        if (!alive || turning.current) continue;
        await w.act('gaze', rand(2, 3.5));
      }
    })();

    return () => {
      alive = false;
      w.stop();
    };
  }, []);

  async function turn(dir) {
    const next = current + dir;
    if (flip || next < 0 || next >= spreads) return;
    const w = walker.current;
    if (prefersReducedMotion()) {
      setSpread(next);
      return;
    }
    turning.current = true;
    const t = tracks.current[0];
    // Run to the page corner and tug it over.
    await w.walkTo(dir > 0 ? t.x1 - 6 : t.x0 + 6, 480);
    w.face(-dir);
    await w.act('pull', 0.4);
    w.face(dir);
    w.setPose('lift');
    setFlip(dir);
    await wait(FLIP_MS);
    setSpread(next);
    setFlip(0);
    w.setPose('idle');
    turning.current = false;
  }

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea')) return;
      if (e.key === 'ArrowRight') turn(1);
      if (e.key === 'ArrowLeft') turn(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  async function upload(e) {
    e.preventDefault();
    setError('');
    if (!file) return setError('Add a photo of the page first.');
    if (!['image/jpeg', 'image/png'].includes(file.type)) return setError('Only JPG or PNG images.');
    if (file.size > MAX_BYTES) return setError('Image must be smaller than 5 MB.');
    setBusy(true);
    try {
      await api.uploadQuote(book.id, file, Number(draft.page), draft.text.trim());
      track('upload_quote', { book_title: book.title, file_kb: Math.round(file.size / 1024) });
      setDraft({ page: '', text: '' });
      setFile(null);
      jumpToNewest.current = true;
      await onUploaded();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const form = { draft, setDraft, file, setFile, busy, error, upload };
  const render = (i, side) =>
    pages[i] ? <Page page={pages[i]} side={side} book={book} count={notes.length} form={form} /> : <div className={`page ${side} blank`} />;

  const base = current * 2;
  let leftIdx = base;
  let rightIdx = base + 1;
  let leaf = null;
  if (flip === 1) {
    rightIdx = base + 3;
    leaf = { cls: 'next', front: base + 1, back: base + 2 };
  } else if (flip === -1) {
    leftIdx = base - 2;
    leaf = { cls: 'prev', front: base, back: base - 1 };
  }

  return (
    <section className="notes-stage" ref={stageRef}>
      <div className="spread-wrap">
        <div className="spread">
          <div className="half left">{render(leftIdx, 'left')}</div>
          <div className="half right">{render(rightIdx, 'right')}</div>
          {leaf && (
            <div className={`leaf ${leaf.cls}`} style={{ animationDuration: `${FLIP_MS}ms` }}>
              <div className="face front">{render(leaf.front, leaf.cls === 'next' ? 'right' : 'left')}</div>
              <div className="face back">{render(leaf.back, leaf.cls === 'next' ? 'left' : 'right')}</div>
            </div>
          )}
          {current > 0 && !flip && <button className="corner prev" onClick={() => turn(-1)} aria-label="Previous pages" />}
          {current < spreads - 1 && !flip && <button className="corner next" onClick={() => turn(1)} aria-label="Next pages" />}
        </div>
      </div>
      <div className="desk" ref={deskRef} />

      <nav className="notes-nav">
        <button className="link" disabled={current === 0 || !!flip} onClick={() => turn(-1)}>‹ Previous</button>
        <span className="muted">
          {quotes ? `${notes.length} ${notes.length === 1 ? 'page' : 'pages'} kept · spread ${current + 1} of ${spreads}` : 'Opening the notebook…'}
        </span>
        <button className="link" disabled={current === spreads - 1 || !!flip} onClick={() => turn(1)}>Next ›</button>
        <button className="pill small" disabled={!!flip} onClick={() => setSpread(spreads - 1)}>✎ Write a new page</button>
      </nav>

      <Character ref={charRef} />
    </section>
  );
}

function Page({ page, side, book, count, form }) {
  return (
    <div className={`page ${side} ${page.kind}`}>
      {page.kind === 'title' && <TitlePage book={book} count={count} />}
      {page.kind === 'note' && <NotePage q={page.q} />}
      {page.kind === 'new' && <NewPage form={form} total={book.totalPages} />}
      {page.kind === 'end' && (
        <div className="end-page">
          <span className="flourish">❦</span>
          <p>to be continued…</p>
        </div>
      )}
    </div>
  );
}

function TitlePage({ book, count }) {
  return (
    <div className="title-page">
      <p className="eyebrow">Notes from</p>
      <h3>{book.title}</h3>
      <p className="by">by {book.author}</p>
      <span className="flourish">❦</span>
      <p className="muted">
        {count === 0 ? 'No pages kept yet.' : `${count} ${count === 1 ? 'page' : 'pages'} kept so far.`}
      </p>
      <p className="hint">Turn the corner of the page and the little reader will pull it over for you.</p>
    </div>
  );
}

const statusLabel = { processing: 'developing…', ready: '', failed: 'unreadable' };

function NotePage({ q }) {
  const tilt = ((hash(q.id) % 7) - 3) * 0.8;
  return (
    <div className="note">
      {q.status === 'ready' && q.thumbnailUrl ? (
        <a className="polaroid" style={{ '--tilt': `${tilt}deg` }} href={q.imageUrl} target="_blank" rel="noreferrer" title="Open full photo">
          <img src={q.thumbnailUrl} alt={`Photo of page ${q.page ?? ''}`} />
          {q.width && <small>{q.width}×{q.height}px</small>}
        </a>
      ) : (
        <div className={`polaroid pending ${q.status}`} style={{ '--tilt': `${tilt}deg` }}>
          <span>{q.status === 'failed' ? 'This photo could not be read' : 'Developing the photo…'}</span>
        </div>
      )}
      {q.text ? <blockquote>{q.text}</blockquote> : <p className="muted no-text">Only the photo was kept.</p>}
      {statusLabel[q.status] && <span className={`stamp ${q.status}`}>{statusLabel[q.status]}</span>}
      <span className="folio">{q.page ? `— p. ${q.page} —` : '— · —'}</span>
    </div>
  );
}

function NewPage({ form, total }) {
  const { draft, setDraft, file, setFile, busy, error, upload } = form;
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <form className="new-page" onSubmit={upload}>
      <p className="eyebrow">A new page</p>
      <label className="page-line">
        From page
        <input type="number" min="1" max={total} placeholder="—" value={draft.page} onChange={(e) => setDraft({ ...draft, page: e.target.value })} />
      </label>
      <label className={`polaroid picker${preview ? ' has' : ''}`}>
        {preview ? <img src={preview} alt="Chosen page photo" /> : <span>+ a photo of the page<br /><small>JPG or PNG, up to 5 MB</small></span>}
        <input type="file" accept="image/jpeg,image/png" onChange={(e) => setFile(e.target.files[0] ?? null)} />
      </label>
      <textarea
        className="lined"
        placeholder="The lines you loved…"
        maxLength={2000}
        value={draft.text}
        onChange={(e) => setDraft({ ...draft, text: e.target.value })}
      />
      {error && <p className="error">{error}</p>}
      <button className="pill primary small" disabled={busy}>{busy ? 'Tucking it in…' : 'Tuck it into the book'}</button>
    </form>
  );
}
