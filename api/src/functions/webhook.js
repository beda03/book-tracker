import { app } from '../lib/router.js';
import { quotes, readItem } from '../lib/cosmos.js';
import { verifySignature } from '../lib/hmac.js';
import { handle, json, HttpError } from '../lib/http.js';

// POST /api/internal/quotes/processed
// Called by the AWS Lambda after it validated the photo and wrote the thumbnail. Not a user endpoint: it is authenticated
// with an HMAC signature whose key lives in Azure Key Vault and AWS SSM.
app.http('quoteProcessedWebhook', {
  route: 'internal/quotes/processed',
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: handle(async (request, context) => {
    const raw = await request.text();
    const ok = verifySignature(
      process.env.WEBHOOK_SECRET,
      request.headers.get('x-timestamp'),
      request.headers.get('x-signature'),
      raw,
    );
    if (!ok) throw new HttpError(401, 'Bad signature');

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw new HttpError(400, 'Body must be valid JSON');
    }
    const { quoteId, userId, status, thumbnailKey, width, height } = body;
    if (!quoteId || !userId || !['ready', 'failed'].includes(status)) {
      throw new HttpError(400, 'quoteId, userId and status (ready|failed) are required');
    }
    if (status === 'ready' && thumbnailKey !== `thumbnails/${userId}/${quoteId}.jpg`) {
      throw new HttpError(400, 'Unexpected thumbnailKey');
    }

    const quote = await readItem(quotes(), quoteId, userId);
    if (!quote) throw new HttpError(404, 'Quote not found');

    await quotes().item(quoteId, userId).replace({
      ...quote,
      status,
      thumbnailKey: status === 'ready' ? thumbnailKey : null,
      width: Number.isInteger(width) ? width : null,
      height: Number.isInteger(height) ? height : null,
      processedAt: new Date().toISOString(),
    });
    context.log(`quote ${quoteId} -> ${status}`);
    return json(200, { ok: true });
  }),
});
