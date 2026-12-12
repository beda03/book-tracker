import { app } from '@azure/functions';
import { randomUUID } from 'node:crypto';
import { requireUser } from '../lib/auth.js';
import { quotes } from '../lib/cosmos.js';
import { handle, json, readJson } from '../lib/http.js';
import { ALLOWED_TYPES, presignGet, presignPut, uploadKey } from '../lib/s3.js';
import { parseUploadRequest } from '../lib/validate.js';
import { ownBook } from './books.js';

// POST /api/books/{bookId}/quotes/upload-url
// Creates a "processing" quote (with the passage text the user typed) and
// returns a presigned S3 PUT URL (AWS). The browser uploads the page photo
// directly to the private bucket; the S3 event triggers the Lambda, which
// validates the image, writes a thumbnail and calls back
// /api/internal/quotes/processed.
app.http('createQuoteUploadUrl', {
  route: 'books/{bookId}/quotes/upload-url',
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: handle(async (request) => {
    const { userId } = await requireUser(request);
    const book = await ownBook(request.params.bookId, userId);
    const { contentType, page, text } = parseUploadRequest(await readJson(request), ALLOWED_TYPES);

    const id = randomUUID();
    const imageKey = uploadKey(userId, id, contentType);
    await quotes().items.create({
      id,
      userId,
      bookId: book.id,
      page: page ?? null,
      imageKey,
      status: 'processing',
      text: text ?? null,
      thumbnailKey: null,
      createdAt: new Date().toISOString(),
    });

    const uploadUrl = await presignPut(imageKey, contentType);
    return json(201, { quoteId: id, uploadUrl, contentType });
  }),
});

// GET /api/books/{bookId}/quotes
app.http('listQuotes', {
  route: 'books/{bookId}/quotes',
  methods: ['GET'],
  authLevel: 'anonymous',
  handler: handle(async (request) => {
    const { userId } = await requireUser(request);
    const book = await ownBook(request.params.bookId, userId);
    const { resources } = await quotes()
      .items.query(
        {
          query: 'SELECT * FROM c WHERE c.userId = @u AND c.bookId = @b ORDER BY c.createdAt DESC',
          parameters: [{ name: '@u', value: userId }, { name: '@b', value: book.id }],
        },
        { partitionKey: userId },
      )
      .fetchAll();

    // Short-lived presigned GET URLs; the bucket itself stays private.
    const items = await Promise.all(
      resources.map(async (q) => ({
        id: q.id,
        page: q.page,
        status: q.status,
        text: q.text,
        width: q.width ?? null,
        height: q.height ?? null,
        createdAt: q.createdAt,
        thumbnailUrl: q.thumbnailKey ? await presignGet(q.thumbnailKey) : null,
        imageUrl: q.status === 'ready' ? await presignGet(q.imageKey) : null,
      })),
    );
    return json(200, items);
  }),
});
