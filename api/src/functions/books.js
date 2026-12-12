import { app } from '../lib/router.js';
import { randomUUID } from 'node:crypto';
import { requireUser } from '../lib/auth.js';
import { books, quotes, readItem } from '../lib/cosmos.js';
import { handle, json, readJson, HttpError } from '../lib/http.js';
import { parseNewBook, parseBookPatch } from '../lib/validate.js';

// GET /api/books  -> the signed-in user's books
app.http('listBooks', {
  route: 'books',
  methods: ['GET'],
  authLevel: 'anonymous', // auth is done by validating the Entra ID token
  handler: handle(async (request) => {
    const { userId } = await requireUser(request);
    const { resources } = await books()
      .items.query(
        {
          query: 'SELECT * FROM c WHERE c.userId = @u ORDER BY c.createdAt DESC',
          parameters: [{ name: '@u', value: userId }],
        },
        { partitionKey: userId },
      )
      .fetchAll();
    return json(200, resources.map(publicBook));
  }),
});

// POST /api/books
app.http('createBook', {
  route: 'books',
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: handle(async (request) => {
    const { userId } = await requireUser(request);
    const data = parseNewBook(await readJson(request));
    const book = { id: randomUUID(), userId, ...data, createdAt: new Date().toISOString() };
    const { resource } = await books().items.create(book);
    return json(201, publicBook(resource));
  }),
});

// PATCH /api/books/{id}  -> reading progress / status
app.http('updateBook', {
  route: 'books/{id}',
  methods: ['PATCH'],
  authLevel: 'anonymous',
  handler: handle(async (request) => {
    const { userId } = await requireUser(request);
    const book = await ownBook(request.params.id, userId);
    const patch = parseBookPatch(await readJson(request), book);
    const updated = { ...book, ...patch, updatedAt: new Date().toISOString() };
    const { resource } = await books().item(book.id, userId).replace(updated);
    return json(200, publicBook(resource));
  }),
});

// DELETE /api/books/{id}  -> also deletes the book's quotes
app.http('deleteBook', {
  route: 'books/{id}',
  methods: ['DELETE'],
  authLevel: 'anonymous',
  handler: handle(async (request) => {
    const { userId } = await requireUser(request);
    const book = await ownBook(request.params.id, userId);
    const { resources } = await quotes()
      .items.query(
        {
          query: 'SELECT c.id FROM c WHERE c.userId = @u AND c.bookId = @b',
          parameters: [{ name: '@u', value: userId }, { name: '@b', value: book.id }],
        },
        { partitionKey: userId },
      )
      .fetchAll();
    await Promise.all(resources.map((q) => quotes().item(q.id, userId).delete()));
    await books().item(book.id, userId).delete();
    return { status: 204 };
  }),
});

export async function ownBook(id, userId) {
  const book = await readItem(books(), id, userId); // partition = user -> cannot read others' data
  if (!book) throw new HttpError(404, 'Book not found');
  return book;
}

function publicBook({ id, title, author, totalPages, currentPage, status, createdAt, updatedAt }) {
  return { id, title, author, totalPages, currentPage, status, createdAt, updatedAt };
}
