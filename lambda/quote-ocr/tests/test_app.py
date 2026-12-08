import hashlib
import hmac
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.modules.setdefault("boto3", mock.MagicMock())  # boto3 is provided by the Lambda runtime
import app  # noqa: E402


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
        app._rekognition = mock.MagicMock()

    def test_parse_key(self):
        self.assertEqual(app.parse_key("uploads/u1/q1.jpg"), ("u1", "q1"))
        self.assertIsNone(app.parse_key("other/u1/q1.jpg"))
        self.assertIsNone(app.parse_key("uploads/q1.jpg"))
        self.assertIsNone(app.parse_key("uploads/u1/noext"))

    def test_extract_text_keeps_confident_lines_only(self):
        app._rekognition.detect_text.return_value = {
            "TextDetections": [
                {"Type": "LINE", "DetectedText": "It was the best", "Confidence": 99},
                {"Type": "LINE", "DetectedText": "of times", "Confidence": 95},
                {"Type": "WORD", "DetectedText": "It", "Confidence": 99},
                {"Type": "LINE", "DetectedText": "blurry", "Confidence": 40},
            ]
        }
        self.assertEqual(app.extract_text("b", "k"), "It was the best of times")

    @mock.patch("urllib.request.urlopen", return_value=FakeResponse())
    def test_handler_sends_signed_ready_webhook(self, urlopen):
        app._rekognition.detect_text.return_value = {
            "TextDetections": [{"Type": "LINE", "DetectedText": "Hello", "Confidence": 99}]
        }
        result = app.handler(s3_event("uploads/user-1/quote%2D1.png"), None)
        self.assertEqual(result, {"processed": 1})

        req = urlopen.call_args[0][0]
        body = req.data.decode()
        self.assertEqual(json.loads(body), {"quoteId": "quote-1", "userId": "user-1", "status": "ready", "text": "Hello"})
        ts = req.get_header("X-timestamp")
        expected = hmac.new(b"s3cret", "{}.{}".format(ts, body).encode(), hashlib.sha256).hexdigest()
        self.assertEqual(req.get_header("X-signature"), expected)

    @mock.patch("urllib.request.urlopen", return_value=FakeResponse())
    def test_handler_reports_failure_when_ocr_errors(self, urlopen):
        app._rekognition.detect_text.side_effect = RuntimeError("boom")
        app.handler(s3_event("uploads/u/q.jpg"), None)
        payload = json.loads(urlopen.call_args[0][0].data.decode())
        self.assertEqual(payload["status"], "failed")
        self.assertIsNone(payload["text"])

    @mock.patch("urllib.request.urlopen")
    def test_handler_ignores_foreign_keys(self, urlopen):
        self.assertEqual(app.handler(s3_event("thumbnails/x.jpg"), None), {"processed": 0})
        urlopen.assert_not_called()


if __name__ == "__main__":
    unittest.main()
