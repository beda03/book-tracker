import { config } from './config.js';
import { getToken } from './auth.js';

async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${config.apiBaseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${await getToken()}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export const api = {
  listBooks: () => call('/books'),
  addBook: (book) => call('/books', { method: 'POST', body: book }),
  updateBook: (id, patch) => call(`/books/${id}`, { method: 'PATCH', body: patch }),
  deleteBook: (id) => call(`/books/${id}`, { method: 'DELETE' }),
  listQuotes: (bookId) => call(`/books/${bookId}/quotes`),

  /** 1) ask Azure API for a presigned URL, 2) PUT the photo straight to private S3 (AWS). */
  async uploadQuote(bookId, file, page, text) {
    const { uploadUrl, contentType } = await call(`/books/${bookId}/quotes/upload-url`, {
      method: 'POST',
      body: { contentType: file.type, page: page || undefined, text: text || undefined },
    });
    const res = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file });
    if (!res.ok) throw new Error(`Upload failed (HTTP ${res.status})`);
  },
};
