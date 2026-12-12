"""
AWS Lambda - triggered by S3 ObjectCreated events (not HTTP).

For every uploaded page photo (s3://<bucket>/uploads/<userId>/<quoteId>.<ext>):
  1. download it and verify it really is a JPEG/PNG image (not just by extension),
  2. invalid files are deleted from the bucket,
  3. valid ones get a 480px JPEG thumbnail written to thumbnails/<userId>/<quoteId>.jpg,
  4. the Azure API webhook is called with an HMAC-signed request so the quote in
     Cosmos DB becomes "ready" (with thumbnail key + dimensions) or "failed".

The HMAC key is read from SSM Parameter Store (SecureString), never from code.
Dependencies: boto3 (in the Lambda runtime) + Pillow (bundled by scripts/build-lambda.sh).
"""
import hashlib
import hmac
import io
import json
import logging
import os
import time
import urllib.parse
import urllib.request

import boto3
from PIL import Image, ImageOps, UnidentifiedImageError

log = logging.getLogger()
log.setLevel(logging.INFO)

Image.MAX_IMAGE_PIXELS = 40_000_000  # decompression-bomb guard

THUMB_WIDTH = 480
MAX_BYTES = 5 * 1024 * 1024
ALLOWED_FORMATS = {"JPEG", "PNG"}

_s3 = None
_ssm = None
_secret = None
_url = None


def s3():
    global _s3
    if _s3 is None:
        _s3 = boto3.client("s3")
    return _s3


def webhook_secret():
    """Read once per container (cold start) and cache."""
    global _ssm, _secret
    if _secret is None:
        resp = ssm().get_parameter(Name=os.environ["WEBHOOK_SECRET_PARAM"], WithDecryption=True)
        _secret = resp["Parameter"]["Value"]
    return _secret


def ssm():
    global _ssm
    if _ssm is None:
        _ssm = boto3.client("ssm")
    return _ssm


def webhook_url():
    """The Azure Container App URL is only known after the Azure stack runs, so
    it is read from SSM (written by infra/azure). WEBHOOK_URL overrides it."""
    global _url
    if _url is None:
        _url = os.environ.get("WEBHOOK_URL") or ssm().get_parameter(
            Name=os.environ["WEBHOOK_URL_PARAM"]
        )["Parameter"]["Value"]
    return _url


def parse_key(key):
    """uploads/<userId>/<quoteId>.<ext> -> (userId, quoteId); None if it does not match."""
    parts = key.split("/")
    if len(parts) != 3 or parts[0] != "uploads" or "." not in parts[2]:
        return None
    user_id = parts[1]
    quote_id = parts[2].rsplit(".", 1)[0]
    if not user_id or not quote_id:
        return None
    return user_id, quote_id


def make_thumbnail(data):
    """Validate image bytes and return (thumbnail_jpeg_bytes, width, height). Raises ValueError if invalid."""
    if len(data) > MAX_BYTES:
        raise ValueError("file too large")
    try:
        with Image.open(io.BytesIO(data)) as probe:
            fmt = probe.format
            probe.verify()  # detects truncated / corrupted files
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise ValueError("not a valid image") from exc
    if fmt not in ALLOWED_FORMATS:
        raise ValueError("unsupported format {}".format(fmt))

    with Image.open(io.BytesIO(data)) as img:
        img = ImageOps.exif_transpose(img)  # respect phone camera orientation
        width, height = img.size
        img = img.convert("RGB")
        if width > THUMB_WIDTH:
            img.thumbnail((THUMB_WIDTH, THUMB_WIDTH * 10))
        out = io.BytesIO()
        img.save(out, format="JPEG", quality=80, optimize=True)
    return out.getvalue(), width, height


def sign(secret, timestamp, body):
    msg = "{}.{}".format(timestamp, body).encode("utf-8")
    return hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def notify(payload):
    body = json.dumps(payload, separators=(",", ":"))
    ts = str(int(time.time()))
    req = urllib.request.Request(
        webhook_url(),
        data=body.encode("utf-8"),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Timestamp": ts,
            "X-Signature": sign(webhook_secret(), ts, body),
        },
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        return resp.status


def process_record(record):
    bucket = record["s3"]["bucket"]["name"]
    key = urllib.parse.unquote_plus(record["s3"]["object"]["key"])
    ids = parse_key(key)
    if ids is None:
        log.warning("ignoring unexpected key %s", key)
        return None
    user_id, quote_id = ids
    payload = {"quoteId": quote_id, "userId": user_id}

    try:
        data = s3().get_object(Bucket=bucket, Key=key)["Body"].read(MAX_BYTES + 1)
        thumb, width, height = make_thumbnail(data)
        thumb_key = "thumbnails/{}/{}.jpg".format(user_id, quote_id)
        s3().put_object(Bucket=bucket, Key=thumb_key, Body=thumb, ContentType="image/jpeg")
        payload.update(status="ready", thumbnailKey=thumb_key, width=width, height=height)
    except ValueError as exc:
        log.warning("rejected %s: %s", key, exc)
        s3().delete_object(Bucket=bucket, Key=key)  # never keep files that are not real images
        payload.update(status="failed", reason=str(exc))
    except Exception:  # noqa: BLE001 - report failure back to the app instead of retrying forever
        log.exception("processing failed for %s", key)
        payload.update(status="failed", reason="processing error")

    code = notify(payload)
    log.info("quote %s -> %s (webhook HTTP %s)", quote_id, payload["status"], code)
    return payload["status"]


def handler(event, context):
    results = [process_record(r) for r in event.get("Records", [])]
    return {"processed": len([r for r in results if r])}
