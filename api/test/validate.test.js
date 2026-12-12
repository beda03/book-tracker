import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNewBook, parseBookPatch, parseUploadRequest } from '../src/lib/validate.js';
import { ALLOWED_TYPES } from '../src/lib/s3.js';

test('parses a new book with defaults', () => {
  const b = parseNewBook({ title: ' Dune ', author: 'Frank Herbert', totalPages: 600 });
  assert.deepEqual(b, { title: 'Dune', author: 'Frank Herbert', totalPages: 600, currentPage: 0, status: 'want' });
});

test('rejects missing title and bad pages', () => {
  assert.throws(() => parseNewBook({ author: 'x', totalPages: 10 }), /title/);
  assert.throws(() => parseNewBook({ title: 'x', author: 'y', totalPages: 0 }), /totalPages/);
  assert.throws(() => parseNewBook({ title: 'x', author: 'y', totalPages: 10, currentPage: 11 }), /currentPage/);
});

test('reaching the last page marks the book finished', () => {
  const p = parseBookPatch({ currentPage: 100 }, { totalPages: 100 });
  assert.deepEqual(p, { currentPage: 100, status: 'finished' });
});

test('patch rejects pages beyond the book and empty bodies', () => {
  assert.throws(() => parseBookPatch({ currentPage: 101 }, { totalPages: 100 }), /currentPage/);
  assert.throws(() => parseBookPatch({}, { totalPages: 100 }), /Nothing/);
});

test('upload request only accepts images', () => {
  assert.deepEqual(parseUploadRequest({ contentType: 'image/png', page: 12, text: ' To be, or not to be ' }, ALLOWED_TYPES), { contentType: 'image/png', page: 12, text: 'To be, or not to be' });
  assert.equal(parseUploadRequest({ contentType: 'image/jpeg' }, ALLOWED_TYPES).text, undefined);
  assert.throws(() => parseUploadRequest({ contentType: 'image/jpeg', text: 'x'.repeat(2001) }, ALLOWED_TYPES), /text/);
  assert.throws(() => parseUploadRequest({ contentType: 'application/pdf' }, ALLOWED_TYPES), /contentType/);
  assert.throws(() => parseUploadRequest({ contentType: 'toString' }, ALLOWED_TYPES), /contentType/);
});
