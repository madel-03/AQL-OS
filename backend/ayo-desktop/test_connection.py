from http.client import HTTPConnection
import json
from unittest import TestCase
from local_bridge import LocalBridge


class PairingTests(TestCase):
    def setUp(self):
        self.requests = []
        self.bridge = LocalBridge(0, "https://example.org", None, self.approve)
        self.bridge.start()
        self.addCleanup(self.bridge.stop)

    def approve(self, future):
        self.requests.append(True)
        future.set_result(self.bridge.new_key())

    def post(self, route="pair", origin="https://example.org", body="{}", key=""):
        conn = HTTPConnection("127.0.0.1", self.bridge.server_port, timeout=3)
        self.addCleanup(conn.close)
        conn.request("POST", "/v1/" + route, body=body, headers={
            "Origin": origin, "Content-Type": "application/json", "Authorization": "Bearer " + key})
        response = conn.getresponse()
        return response.status, json.loads(response.read() or "{}")

    def test_pairing_is_limited_to_origin_and_requires_consent(self):
        self.assertEqual(self.post(origin="https://other.example.org")[0], 403)
        self.assertEqual(self.post(body='{"action":"status"}')[0], 400)
        self.assertFalse(self.requests)
        self.bridge.pair_request = lambda future: future.set_result(None)
        self.assertEqual(self.post()[0], 403)
        self.assertFalse(self.bridge.key)

    def test_pairing_and_rotation(self):
        previous = self.bridge.new_key()
        code, result = self.post()
        self.assertEqual(code, 200)
        self.assertEqual(len(self.requests), 1)
        self.assertEqual(self.post()[0], 429)
        for key, expected in [(previous, 401), (result["key"], 200)]:
            self.assertEqual(self.post("action", body='{"action":"status"}', key=key)[0], expected)
