import hashlib
import hmac
import io
import json
import os
import sys
import unittest
from unittest import mock

from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.modules.setdefault("boto3", mock.MagicMock())  # boto3 is provided by the Lambda runtime
import app  # noqa: E402


def image_bytes(fmt="JPEG", size=(1200, 1600)):
    buf = io.BytesIO()
    Image.new("RGB", size, (200, 180, 150)).save(buf, format=fmt)
    return buf.getvalue()


def s3_event(key):
    return {"Records": [{"s3": {"bucket": {"name": "b"}, "object": {"key": key}}}]}


class FakeResponse:
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class LambdaTests(unittest.TestCase):
    def setUp(self):
        os.environ["WEBHOOK_URL"] = "https://example.test/api/internal/quotes/processed"
        os.environ["WEBHOOK_SECRET_PARAM"] = "/booktracker/webhook-secret"
        app._secret = "s3cret"
        app._s3 = mock.MagicMock()

    def put_upload(self, data):
        body = mock.MagicMock()
        body.read.return_value = data
        app._s3.get_object.return_value = {"Body": body}

    def test_parse_key(self):
        self.assertEqual(app.parse_key("uploads/u1/q1.jpg"), ("u1", "q1"))
        self.assertIsNone(app.parse_key("thumbnails/u1/q1.jpg"))
        self.assertIsNone(app.parse_key("uploads/q1.jpg"))
        self.assertIsNone(app.parse_key("uploads/u1/noext"))

    def test_make_thumbnail_resizes_and_keeps_dimensions(self):
        thumb, w, h = app.make_thumbnail(image_bytes("PNG", (1200, 1600)))
        self.assertEqual((w, h), (1200, 1600))
        with Image.open(io.BytesIO(thumb)) as t:
            self.assertEqual(t.format, "JPEG")
            self.assertEqual(t.size, (480, 640))

    def test_small_images_are_not_upscaled(self):
        thumb, w, _ = app.make_thumbnail(image_bytes("JPEG", (300, 200)))
        with Image.open(io.BytesIO(thumb)) as t:
            self.assertEqual(t.size, (300, 200))

    def test_rejects_non_images_and_other_formats(self):
        with self.assertRaises(ValueError):
            app.make_thumbnail(b"%PDF-1.7 not an image")
        with self.assertRaises(ValueError):
            app.make_thumbnail(image_bytes("GIF", (10, 10)))

    @mock.patch("urllib.request.urlopen", return_value=FakeResponse())
    def test_valid_upload_writes_thumbnail_and_signed_webhook(self, urlopen):
        self.put_upload(image_bytes())
        result = app.handler(s3_event("uploads/user-1/quote%2D1.jpg"), None)
        self.assertEqual(result, {"processed": 1})

        put = app._s3.put_object.call_args.kwargs
        self.assertEqual(put["Key"], "thumbnails/user-1/quote-1.jpg")
        self.assertEqual(put["ContentType"], "image/jpeg")

        req = urlopen.call_args[0][0]
        body = req.data.decode()
        self.assertEqual(
            json.loads(body),
            {"quoteId": "quote-1", "userId": "user-1", "status": "ready",
             "thumbnailKey": "thumbnails/user-1/quote-1.jpg", "width": 1200, "height": 1600},
        )
        ts = req.get_header("X-timestamp")
        expected = hmac.new(b"s3cret", "{}.{}".format(ts, body).encode(), hashlib.sha256).hexdigest()
        self.assertEqual(req.get_header("X-signature"), expected)

    @mock.patch("urllib.request.urlopen", return_value=FakeResponse())
    def test_invalid_upload_is_deleted_and_reported(self, urlopen):
        self.put_upload(b"definitely not an image")
        app.handler(s3_event("uploads/u/q.jpg"), None)
        app._s3.delete_object.assert_called_once_with(Bucket="b", Key="uploads/u/q.jpg")
        app._s3.put_object.assert_not_called()
        payload = json.loads(urlopen.call_args[0][0].data.decode())
        self.assertEqual(payload["status"], "failed")

    @mock.patch("urllib.request.urlopen")
    def test_handler_ignores_foreign_keys(self, urlopen):
        self.assertEqual(app.handler(s3_event("thumbnails/u/q.jpg"), None), {"processed": 0})
        urlopen.assert_not_called()


if __name__ == "__main__":
    unittest.main()
