"""
AWS Lambda - triggered by S3 ObjectCreated events (not HTTP).

For every uploaded page photo (s3://<bucket>/uploads/<userId>/<quoteId>.<ext>):
  1. run Amazon Rekognition DetectText on the image (read straight from S3),
  2. join the detected LINEs into the quote text,
  3. call the Azure API webhook with an HMAC-signed request so the quote in
     Cosmos DB becomes "ready" (or "failed").

The HMAC key is read from SSM Parameter Store (SecureString), never from code.
Only the standard library + boto3 (bundled in the Lambda runtime) are used.
"""
import hashlib
import hmac
import json
import logging
import os
import time
import urllib.parse
import urllib.request

import boto3

log = logging.getLogger()
log.setLevel(logging.INFO)

_rekognition = None
_ssm = None
_secret = None

MIN_CONFIDENCE = 80.0
MAX_TEXT = 5000


def rekognition():
    global _rekognition
    if _rekognition is None:
        _rekognition = boto3.client("rekognition")
    return _rekognition


def webhook_secret():
    """Read once per container (cold start) and cache."""
    global _ssm, _secret
    if _secret is None:
        if _ssm is None:
            _ssm = boto3.client("ssm")
        resp = _ssm.get_parameter(Name=os.environ["WEBHOOK_SECRET_PARAM"], WithDecryption=True)
        _secret = resp["Parameter"]["Value"]
    return _secret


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


def extract_text(bucket, key):
    resp = rekognition().detect_text(Image={"S3Object": {"Bucket": bucket, "Name": key}})
    lines = [
        d["DetectedText"]
        for d in resp.get("TextDetections", [])
        if d.get("Type") == "LINE" and d.get("Confidence", 0) >= MIN_CONFIDENCE
    ]
    return " ".join(lines)[:MAX_TEXT]


def sign(secret, timestamp, body):
    msg = "{}.{}".format(timestamp, body).encode("utf-8")
    return hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def notify(payload):
    body = json.dumps(payload, separators=(",", ":"))
    ts = str(int(time.time()))
    req = urllib.request.Request(
        os.environ["WEBHOOK_URL"],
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

    try:
        text = extract_text(bucket, key)
        status = "ready" if text else "failed"
    except Exception:  # noqa: BLE001 - report failure back to the app instead of retrying forever
        log.exception("OCR failed for %s", key)
        text, status = None, "failed"

    code = notify({"quoteId": quote_id, "userId": user_id, "status": status, "text": text})
    log.info("quote %s -> %s (webhook HTTP %s, %d chars)", quote_id, status, code, len(text or ""))
    return status


def handler(event, context):
    results = [process_record(r) for r in event.get("Records", [])]
    return {"processed": len([r for r in results if r])}
