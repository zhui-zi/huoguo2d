"""Exercise the HTTP handler with a local client and a simulated WebDAV service."""

import http.client
import json
import threading
import unittest
from http.server import HTTPServer
from unittest.mock import Mock, patch

from nutstore import DAV, FILE, FOLDER, ORIGIN, Relay


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.server = HTTPServer(('127.0.0.1', 0), Relay)
        self.worker = threading.Thread(target=self.server.serve_forever, args=(0.02,))
        self.worker.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.worker.join)
        self.addCleanup(self.server.shutdown)
        self.account = {'account': 'dev@example.invalid', 'password': 'offline-only'}
        self.calls = []
        self.replies = []

        def upstream(host, timeout):
            client = Mock()

            def record(method, path, body, headers):
                self.calls.append((host, method, path, body, dict(headers)))

            def answer():
                status, body, headers = self.replies.pop(0)
                return Mock(status=status, read=lambda n: body[:n], getheader=headers.get)
            client.request.side_effect = record
            client.getresponse.side_effect = answer
            return client

        replacement = patch('http.client.HTTPSConnection', side_effect=upstream)
        replacement.start()
        self.addCleanup(replacement.stop)

    def post(self, body, origin=ORIGIN):
        headers = {'Content-Type': 'application/json', 'Origin': origin, 'X-Game-Sync': '1'}
        client = http.client.HTTPConnection(*self.server.server_address, timeout=3)
        try:
            client.request('POST', '/api/nutstore', json.dumps({**self.account, **body}), headers)
            response = client.getresponse()
            self.assertIn('no-store', response.getheader('Cache-Control'))
            raw = response.read()
            self.assertNotIn(self.account['password'].encode(), raw)
            self.assertNotIn(self.account['account'].encode(), raw)
            return response.status, json.loads(raw)
        finally:
            client.close()

    def test_creation_readback_and_conditional_update(self):
        save = dict(version=3, menu=[0, 32], tables=[], totals={'served': 12})
        raw = json.dumps(save, separators=(',', ':')).encode()
        self.replies = [(404, b'', {}), (201, b'', {}), (201, b'', {}), (200, raw, {})]
        status, receipt = self.post(dict(op='write', base=None, save=save))
        self.assertEqual(status, 200)
        self.assertEqual([r[1:3] for r in self.calls],
                         [('GET', FILE), ('MKCOL', FOLDER), ('PUT', FILE), ('GET', FILE)])
        self.assertTrue(all(r[0] == DAV and 'Authorization' in r[4] for r in self.calls))
        self.assertEqual(self.calls[2][3], raw)
        self.assertEqual(self.calls[2][4]['If-None-Match'], '*')
        self.replies = [(200, raw, {'ETag': '"v1"'}), (412, b'', {})]
        status, _ = self.post(dict(op='write', base=receipt['revision'], save=dict(save, day=3)))
        self.assertEqual(status, 409)
        self.assertEqual(self.calls[-1][4]['If-Match'], '"v1"')

    def test_signed_download_returns_data_without_forwarding_the_password(self):
        self.replies = [
            (302, b'', {'Location': 'https://files.jianguoyun.com/download?fixture=1'}),
            (200, b'{"version":3,"menu":[],"tables":[],"totals":{}}', {}),
        ]
        status, result = self.post(dict(op='read'))
        self.assertEqual(status, 200)
        self.assertEqual(result['save']['version'], 3)
        self.assertNotIn('Authorization', self.calls[-1][4])
        self.assertEqual(self.calls[-1][0:3], ('files.jianguoyun.com', 'GET', '/download?fixture=1'))

    def test_origin_and_upstream_outcomes(self):
        self.assertEqual(self.post(dict(op='read'), 'https://example.invalid')[0], 403)
        self.assertFalse(self.calls)
        for code in (401, 403, 429, 507):
            self.replies = [(code, b'', {})]
            self.assertEqual(self.post(dict(op='read'))[0], code)
        self.replies = [(404, b'', {})]
        self.assertEqual(self.post(dict(op='read')), (200, dict(revision=None, save=None)))


if __name__ == '__main__':
    unittest.main()
