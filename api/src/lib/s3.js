import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// Credentials come from AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, loaded from
// Azure Key Vault at startup (src/lib/secrets.js), never from configuration.
let client;
const s3 = () => (client ??= new S3Client({ region: process.env.S3_REGION }));

export const ALLOWED_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png' };

export function uploadKey(userId, quoteId, contentType) {
  return `uploads/${userId}/${quoteId}.${ALLOWED_TYPES[contentType]}`;
}

export function presignPut(key, contentType) {
  return getSignedUrl(
    s3(),
    new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, ContentType: contentType }),
    { expiresIn: 300 },
  );
}

export function presignGet(key) {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }), {
    expiresIn: 900,
  });
}
