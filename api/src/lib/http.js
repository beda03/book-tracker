export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (status, body) => ({ status, jsonBody: body });

/** Wraps a handler: converts thrown HttpError / unexpected errors into JSON responses. */
export function handle(fn) {
  return async (request, context) => {
    try {
      return await fn(request, context);
    } catch (err) {
      if (err instanceof HttpError) return json(err.status, { error: err.message });
      context.error(err);
      return json(500, { error: 'Internal server error' });
    }
  };
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, 'Body must be valid JSON');
  }
}
