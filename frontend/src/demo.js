// Local design preview without Azure/AWS: `VITE_DEMO=1 npm run dev`.
// Same interface as `api` in api.js, backed by an in-memory store.
// Never enabled in a normal build (VITE_DEMO is not set there).

const delay = (ms = 250) => new Promise((r) => setTimeout(r, ms));
const now = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60000).toISOString();

function pagePhoto(seed, tint) {
  const lines = Array.from({ length: 11 }, (_, i) => {
    const w = 150 - ((seed * (i + 3)) % 50);
    return `<rect x="24" y="${34 + i * 15}" width="${w}" height="5" rx="2" fill="#6b5240" opacity=".45"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 220 220">
    <rect width="220" height="220" fill="${tint}"/>
    <rect x="12" y="14" width="196" height="200" rx="3" fill="#fbf4e6" transform="rotate(-2 110 110)"/>
    ${lines}
    <rect x="24" y="94" width="120" height="14" fill="#f2c94c" opacity=".45"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

let nextId = 100;
const id = () => `demo-${nextId++}`;

const books = [
  { id: 'b-atlas', title: 'Atlas of Small Islands', author: 'Mira Calder', totalPages: 312, currentPage: 140, status: 'reading' },
  { id: 'b-tea', title: 'Tea at the Lighthouse', author: 'Jonah Reyes', totalPages: 228, currentPage: 228, status: 'finished' },
  { id: 'b-clouds', title: 'How Clouds Learn', author: 'Ayla Demir', totalPages: 410, currentPage: 96, status: 'reading' },
  { id: 'b-garden', title: 'The Patient Garden', author: 'Eli Brandt', totalPages: 180, currentPage: 30, status: 'reading' },
  { id: 'b-river', title: 'River Letters', author: 'Noor Haddad', totalPages: 264, currentPage: 0, status: 'reading' },
  { id: 'b-code', title: 'Cloud Systems, Gently', author: 'P. Okafor', totalPages: 520, currentPage: 210, status: 'reading' },
  { id: 'b-moth', title: 'Moths & Lanterns', author: 'Sela Ivers', totalPages: 150, currentPage: 150, status: 'finished' },
  { id: 'b-maps', title: 'Maps for the Lost', author: 'Tomas Vey', totalPages: 350, currentPage: 12, status: 'reading' },
].map((b, i) => ({ ...b, createdAt: now(500 - i), updatedAt: now(10) }));

const quotes = {
  'b-atlas': [
    { page: 12, text: 'Every island keeps one secret road that only the tide remembers.', tint: '#e8d3b5' },
    { page: 57, text: 'She folded the map so the sea was on the outside, to keep the towns warm.', tint: '#d6c7a8' },
    { page: 133, text: 'Distance is just a word for the stories we have not told yet.', tint: '#e5c9a7' },
  ],
  'b-clouds': [{ page: 41, text: 'The sky does not hurry, and still everything arrives.', tint: '#cfd9d6' }],
};

const store = Object.fromEntries(
  Object.entries(quotes).map(([bookId, list]) => [
    bookId,
    list.map((q, i) => {
      const url = pagePhoto(q.page, q.tint);
      return {
        id: `${bookId}-q${i}`, page: q.page, text: q.text, status: 'ready', width: 1080, height: 1440,
        createdAt: now(300 - i * 20), thumbnailUrl: url, imageUrl: url,
      };
    }),
  ]),
);

export const demoAccount = { name: 'Demo Reader' };

export const demoApi = {
  async listBooks() { await delay(); return books.map((b) => ({ ...b })); },
  async addBook(b) {
    await delay();
    const book = { id: id(), currentPage: 0, ...b, createdAt: now(), updatedAt: now() };
    books.push(book);
    return { ...book };
  },
  async updateBook(bookId, patch) {
    await delay();
    const b = books.find((x) => x.id === bookId);
    Object.assign(b, patch, { updatedAt: now() });
    b.status = b.currentPage >= b.totalPages ? 'finished' : 'reading';
    return { ...b };
  },
  async deleteBook(bookId) {
    await delay();
    books.splice(books.findIndex((x) => x.id === bookId), 1);
    delete store[bookId];
    return null;
  },
  async listQuotes(bookId) { await delay(); return (store[bookId] ?? []).map((q) => ({ ...q })); },
  async uploadQuote(bookId, file, page, text) {
    await delay(600);
    const q = {
      id: id(), page: page || null, text: text || null, status: 'processing', width: null, height: null,
      createdAt: now(), thumbnailUrl: null, imageUrl: null,
    };
    (store[bookId] ??= []).push(q);
    // pretend to be the Lambda
    setTimeout(() => {
      const url = URL.createObjectURL(file);
      Object.assign(q, { status: 'ready', thumbnailUrl: url, imageUrl: url, width: 1200, height: 1600 });
    }, 3500);
  },
};
