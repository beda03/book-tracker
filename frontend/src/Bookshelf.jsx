import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Character, { Helper } from './Character.jsx';
import { World, crewFor, shelfNeeds } from './world.js';
import { Walker, prefersReducedMotion } from './walker.js';

// matte, opaque pastels
const PALETTE = ['#d6825f', '#d4a24c', '#5f8e91', '#b9714f', '#d9b062', '#527488', '#a9634a', '#cf8a66', '#6b849b'];
const GAP = 3;
export const PLANK_Z = 16; // the plank's front edge sits this far in front of the spines
const SIDE_PAD = 18;

export const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
export const bookColor = (book) => PALETTE[hash(book.id) % PALETTE.length];
const spineWidth = (b) => Math.round(Math.min(52, Math.max(26, 18 + b.totalPages / 22)));
const spineHeight = (b) => 104 + (hash(`${b.id}h`) % 34);
export const percent = (b) => Math.min(100, Math.round(((b.currentPage ?? 0) / b.totalPages) * 100));

function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Plain spines, a stack, a plant: fills the space the user's books leave free.
function decor(shelf, space) {
  const rnd = random(shelf * 977 + 31);
  const needs = shelfNeeds(shelf);
  const items = [];
  let left = space - 12;
  // what this shelf's crew needs comes first: a plant to water, a stack to sit on
  if (needs.stack && left > 90) {
    items.push({ kind: 'stack', w: 78, key: `d${shelf}-stack` });
    left -= 78 + GAP;
  }
  const plant = needs.plant && left > 60 ? { kind: 'plant', w: 46, key: `d${shelf}-plant` } : null;
  if (plant) left -= 46 + GAP;
  while (left > 24) {
    const r = rnd();
    const has = (k) => items.some((i) => i.kind === k);
    let item;
    if (r < 0.1 && left > 60 && !has('plant') && !plant) item = { kind: 'plant', w: 46 };
    else if (r < 0.22 && left > 90 && !has('stack')) item = { kind: 'stack', w: 78 };
    else {
      item = {
        kind: 'spine',
        w: 15 + Math.floor(rnd() * 17),
        h: 74 + Math.floor(rnd() * 52),
        c: PALETTE[Math.floor(rnd() * PALETTE.length)],
      };
    }
    item.key = `d${shelf}-${items.length}`;
    items.push(item);
    left -= item.w + GAP;
  }
  // the plant goes in the middle of the decor, away from the stack
  if (plant) items.splice(Math.max(1, Math.ceil(items.length / 2)), 0, plant);
  // a last one leaning on its neighbour
  const last = items.at(-1);
  if (last?.kind === 'spine') last.lean = true;
  return items;
}

function layout(books, width, minShelves) {
  const inner = Math.max(280, width - SIDE_PAD * 2);
  const rows = [[]];
  let used = 0;
  for (const b of books) {
    const w = spineWidth(b) + GAP;
    if (used + w > inner - 30 && rows.at(-1).length) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1).push(b);
    used += w;
  }
  while (rows.length < minShelves) rows.push([]);
  return rows.map((list, i) => {
    const taken = list.reduce((s, b) => s + spineWidth(b) + GAP, 0);
    const extras = decor(i, inner - taken);
    const before = i % 2 === 1 && list.length ? extras.splice(0, Math.min(2, Math.floor(extras.length / 3))) : [];
    return { books: list, before, after: extras };
  });
}

// The other faces of a book: real 3D faces, folded back from the spine with
// CSS transforms, so the camera sees the page edges on top and the covers.
const Faces = ({ top = true, sides = 'rl' }) => (
  <>
    {top && <i className="face top" />}
    {sides.includes('r') && <i className="face side r" />}
    {sides.includes('l') && <i className="face side l" />}
  </>
);

function Decor({ item }) {
  if (item.kind === 'plant') {
    return (
      <div className="deco plant" style={{ width: item.w }}>
        <svg viewBox="0 0 46 74" width="46" height="74">
          <path d="M23 46 C10 40 4 26 9 16 C16 24 20 34 23 46Z" fill="#8fb294" />
          <path d="M23 46 C34 38 42 26 38 12 C30 20 25 32 23 46Z" fill="#9dbfa2" />
          <path d="M23 46 C20 30 22 14 26 4 C30 16 28 32 23 46Z" fill="#7fa385" />
          <path d="M11 46 H35 L32 72 H14Z" fill="#d39478" />
          <rect x="9" y="44" width="28" height="6" rx="2" fill="#c98c72" />
        </svg>
      </div>
    );
  }
  if (item.kind === 'stack') {
    return (
      <div className="deco stack" style={{ width: item.w }}>
        <span style={{ '--c': '#5f8e91', width: 66 }}><Faces /></span>
        <span style={{ '--c': '#d4a24c', width: 74, marginLeft: -4 }}><Faces /></span>
        <span style={{ '--c': '#d6825f', width: 70 }}><Faces /></span>
        <span style={{ '--c': '#527488', width: 76, marginLeft: -2 }}><Faces /></span>
      </div>
    );
  }
  return (
    <div
      className={`deco deco-spine${item.lean ? ' lean' : ''}`}
      style={{ width: item.w, height: item.h, '--c': item.c }}
    >
      <Faces />
    </div>
  );
}

// Flat silhouette of a shelf; CSS stretches it into the long shadow cast down-left.
function Cast({ shelf }) {
  const dims = (d) => (d.kind === 'plant' ? { w: 46, h: 74, round: true } : d.kind === 'stack' ? { w: d.w, h: 52 } : { w: d.w, h: d.h, lean: d.lean });
  const items = [
    ...shelf.before.map((d) => ({ key: d.key, ...dims(d) })),
    ...shelf.books.map((b) => ({ key: b.id, w: spineWidth(b), h: spineHeight(b) })),
    ...shelf.after.map((d) => ({ key: d.key, ...dims(d) })),
  ];
  return (
    <div className="shelf-cast" aria-hidden="true">
      <div className="cast-row">
        {items.map((i) => (
          <i key={i.key} className={i.lean ? 'lean' : i.round ? 'round' : ''} style={{ width: i.w, height: i.h }} />
        ))}
      </div>
      <div className="cast-plank" />
    </div>
  );
}

// Keep a hover label inside the window.
function fitTag(el) {
  const tag = el.querySelector('.tag');
  if (!tag) return;
  tag.style.setProperty('--shift', '0px');
  const r = tag.getBoundingClientRect();
  const shift = r.left < 10 ? 10 - r.left : r.right > innerWidth - 10 ? innerWidth - 10 - r.right : 0;
  tag.style.setProperty('--shift', `${shift}px`);
}

/**
 * The shelves. `books` are the user's own (clickable); everything else is decor.
 * Clicking a book sends the little reader to fetch it, then calls onOpen(book).
 */
export default function Bookshelf({ books, onOpen, openId, minShelves = 3, emptyHint }) {
  const rootRef = useRef(null);
  const charRef = useRef(null);
  const walker = useRef(null);
  const tracks = useRef([]);
  const taken = useRef(null);
  const [width, setWidth] = useState(0);
  const crewEls = useRef(new Map());
  const world = useRef(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    setWidth(root.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  const shelves = useMemo(() => layout(books ?? [], width, minShelves), [books, width, minShelves]);
  const crew = useMemo(() => crewFor(shelves.length), [shelves.length]);

  // Where the planks are, in shelf-container coordinates. Read from the layout
  // (offsets), not the screen: the 3D projection must not move the tracks.
  useLayoutEffect(() => {
    const root = rootRef.current;
    tracks.current = [...root.querySelectorAll('.plank')].map((p) => {
      const shelf = p.offsetParent;
      const top = shelf.offsetTop + p.offsetTop;
      const left = shelf.offsetLeft + p.offsetLeft;
      return { y: top + 3, x0: left + 26, x1: left + p.offsetWidth - 26 };
    });
  }, [shelves]);

  useEffect(() => {
    const w = new Walker(charRef.current, { tracks: () => tracks.current, z: PLANK_Z + 1 });
    walker.current = w;
    const last = tracks.current.length - 1;
    w.place(last, (tracks.current[last]?.x0 ?? 0) + 60);
    const root = rootRef.current;
    const move = (e) => {
      const r = root.getBoundingClientRect();
      w.setPointer({ x: e.clientX - r.left, y: e.clientY - r.top });
      // the camera drifts with the pointer: you look around the shelves
      const mx = e.clientX / innerWidth - 0.5;
      const my = e.clientY / innerHeight;
      root.style.setProperty('--cam-x', `${Math.round(mx * 560)}px`);
      root.style.setProperty('--cam-y', `${Math.round(-260 + my * 260)}px`);
    };
    const leave = () => w.setPointer(null);
    window.addEventListener('pointermove', move);
    document.documentElement.addEventListener('pointerleave', leave);
    w.start();
    return () => {
      w.stop();
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', leave);
    };
  }, []);

  // The crew gets to work once the shelves exist.
  const crewKey = crew.map((c) => c.key).join();
  useEffect(() => {
    if (!width) return undefined;
    const wld = new World({
      root: rootRef.current,
      tracks: () => tracks.current,
      z: PLANK_Z + 1,
      members: crew.map((spec) => ({ spec, el: crewEls.current.get(spec.key) })).filter((m) => m.el),
    });
    world.current = wld;
    wld.start();
    if (openId) wld.pause();
    return () => wld.destroy();
  }, [crewKey, width > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  // The card closed: slide the book back in and wave.
  const wasOpen = useRef(false);
  useEffect(() => {
    const w = walker.current;
    if (openId) {
      wasOpen.current = true;
      w.stop();
      world.current?.pause();
      return;
    }
    w.start();
    world.current?.resume();
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const el = taken.current;
    taken.current = null;
    if (el?.isConnected) {
      el.classList.remove('taken');
      el.animate(
        [{ transform: 'translateY(-26px) rotate(-6deg)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 520, easing: 'cubic-bezier(.3,1.4,.5,1)' },
      );
    }
    w.act('wave', 1.1).then(() => {
      w.busy = false;
    });
  }, [openId]);

  async function fetchBook(book, el) {
    const w = walker.current;
    if (w.busy) return;
    if (prefersReducedMotion()) {
      onOpen(book);
      return;
    }
    w.busy = true;
    const box = rootRef.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cx = r.left - box.left + r.width / 2;
    const side = w.x <= cx ? -1 : 1; // stand on the near side of the spine
    await w.goTo(Number(el.dataset.shelf), cx + side * Math.min(10, r.width / 2), 340);
    w.face(-side);

    el.classList.add('tugging');
    await w.act('pull', 0.85);
    el.classList.remove('tugging');

    // The book comes out: a copy flies up into the reader's hands…
    const from = el.getBoundingClientRect();
    const fly = el.cloneNode(true);
    fly.className = 'spine flying';
    fly.removeAttribute('data-shelf');
    Object.assign(fly.style, {
      left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
    });
    document.body.appendChild(fly);
    el.classList.add('taken');
    taken.current = el;

    const now = rootRef.current.getBoundingClientRect();
    const fx = from.left + from.width / 2;
    const fy = from.top + from.height / 2;
    const hands = `translate(${now.left + w.x - fx}px, ${now.top + w.y - 66 - fy}px) rotate(${w.facing * 84}deg) scale(.42)`;
    w.setPose('lift');
    await fly.animate([{ transform: 'none' }, { transform: hands }], {
      duration: 430, easing: 'cubic-bezier(.3,1.35,.5,1)', fill: 'forwards',
    }).finished;

    // …and is held out to you.
    await w.act('offer', 0.45);
    const centre = `translate(${innerWidth / 2 - fx}px, ${innerHeight / 2 - fy}px) rotate(0deg) scale(2.6)`;
    await fly.animate(
      [{ transform: hands, opacity: 1 }, { transform: centre, opacity: 0.85, offset: 0.8 }, { transform: centre, opacity: 0 }],
      { duration: 520, easing: 'cubic-bezier(.55,0,.25,1)', fill: 'forwards' },
    ).finished;
    fly.remove();
    w.setPose('idle');
    onOpen(book);
  }

  const noBooks = books && books.length === 0;

  return (
    <div className="library" ref={rootRef}>
      {shelves.map((shelf, i) => (
        <div className="shelf" key={i}>
          <Cast shelf={shelf} />
          <div className="shelf-items">
            {shelf.before.map((d) => <Decor key={d.key} item={d} />)}
            {shelf.books.map((b) => {
              const pct = percent(b);
              return (
                <button
                  key={b.id}
                  className={`spine book ${b.status}`}
                  data-shelf={i}
                  style={{ width: spineWidth(b), height: spineHeight(b), '--c': bookColor(b), '--w': `${spineWidth(b)}px` }}
                  onClick={(e) => fetchBook(b, e.currentTarget)}
                  onPointerEnter={(e) => fitTag(e.currentTarget)}
                  onFocus={(e) => fitTag(e.currentTarget)}
                  aria-label={`${b.title} by ${b.author}, ${pct}% read`}
                >
                  <Faces />
                  <span className="spine-title">{b.title}</span>
                  {b.status !== 'finished' && pct > 0 && <i className="ribbon" />}
                  <span className="tag">
                    {b.title}
                    <small>{pct}%</small>
                  </span>
                </button>
              );
            })}
            {shelf.after.map((d) => <Decor key={d.key} item={d} />)}
          </div>
          <div className="plank">
            <i className="face top" />
            <i className="face side r" />
            <i className="face side l" />
          </div>
          {i === 0 && noBooks && emptyHint && <p className="shelf-hint">{emptyHint}</p>}
        </div>
      ))}
      {crew.map((c) => (
        <Helper
          key={c.key}
          role={c.role}
          color={c.color}
          tool={c.tool}
          ref={(el) => (el ? crewEls.current.set(c.key, el) : crewEls.current.delete(c.key))}
        />
      ))}
      <Character ref={charRef} />
    </div>
  );
}
