import { HttpError } from './http.js';

const STATUSES = ['want', 'reading', 'finished'];

function str(value, field, { max = 200, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string' || value.trim().length > max) {
    throw new HttpError(400, `${field} must be a string up to ${max} chars`);
  }
  return value.trim();
}

function int(value, field, { min = 0, max = 100000, required = true } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, `${field} must be an integer between ${min} and ${max}`);
  }
  return value;
}

export function parseNewBook(body) {
  const totalPages = int(body.totalPages, 'totalPages', { min: 1 });
  return {
    title: str(body.title, 'title'),
    author: str(body.author, 'author'),
    totalPages,
    currentPage: int(body.currentPage ?? 0, 'currentPage', { max: totalPages }),
    status: parseStatus(body.status ?? 'want'),
  };
}

export function parseBookPatch(body, book) {
  const patch = {};
  if (body.currentPage !== undefined) {
    patch.currentPage = int(body.currentPage, 'currentPage', { max: book.totalPages });
  }
  if (body.status !== undefined) patch.status = parseStatus(body.status);
  if (patch.currentPage === book.totalPages && patch.status === undefined) patch.status = 'finished';
  if (Object.keys(patch).length === 0) throw new HttpError(400, 'Nothing to update');
  return patch;
}

function parseStatus(status) {
  if (!STATUSES.includes(status)) throw new HttpError(400, `status must be one of ${STATUSES.join(', ')}`);
  return status;
}

export function parseUploadRequest(body, allowedTypes) {
  if (!Object.hasOwn(allowedTypes, body.contentType)) {
    throw new HttpError(400, `contentType must be one of ${Object.keys(allowedTypes).join(', ')}`);
  }
  return {
    contentType: body.contentType,
    page: int(body.page, 'page', { min: 1, required: false }),
    text: str(body.text, 'text', { max: 2000, required: false }),
  };
}
