import json
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor

from nutstore import Failure, revision, sync


class MemoryDAV:
    def __init__(self):
        self.file = None
        self.history = []
        self.rewrite = False

    def __call__(self, auth, method, data=b'', conditions=None):
        assert auth.startswith('Basic ')
        self.history.append(method)
        if method == 'GET':
            return self.file, '"etag"' if self.file else None
        if method == 'MKCOL':
            return None, None
        assert method == 'PUT'
        assert conditions == ({'If-None-Match': '*'} if self.file is None else {'If-Match': '"etag"'})
        self.file = data if not self.rewrite else b'{}'
        return b'', None


class RelayTests(unittest.TestCase):
    def setUp(self):
        self.dav = MemoryDAV()
        self.body = dict(account='test@example.invalid', password='fixture')
        self.game = dict(version=3, tables=[], menu=[0, 32], totals={'served': 28})

    def read(self):
        return sync(dict(self.body, op='read'), self.dav)

    def write(self, base, game):
        return sync(dict(self.body, op='write', base=base, save=game), self.dav)

    def test_first_sync_and_update(self):
        self.assertEqual(self.read(), dict(revision=None, save=None))
        receipt = self.write(None, self.game)
        self.assertEqual(self.read()['save'], self.game)
        self.assertEqual(self.dav.history, ['GET', 'GET', 'MKCOL', 'PUT', 'GET', 'GET'])
        newer = dict(self.game, day=5)
        self.write(receipt['revision'], newer)
        self.assertEqual(self.read()['save'], newer)
        self.assertNotIn('fixture', json.dumps(self.read()))

    def test_two_devices_can_never_silently_overwrite_each_other(self):
        base = self.write(None, self.game)['revision']
        barrier = threading.Barrier(2)

        def change(day):
            barrier.wait(timeout=5)
            try:
                return self.write(base, dict(self.game, day=day))['revision']
            except Failure as err:
                return err.status

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(change, [5, 6]))
        self.assertCountEqual(results, [409, revision(self.dav.file)])
        self.assertEqual(self.dav.history.count('PUT'), 2)

    def test_reject_bad_data_before_write(self):
        for bad in (None, {}, {'version': 8}, {'tables': []}):
            with self.assertRaises(Failure):
                self.write(None, bad)
        self.dav.file = b'broken'
        with self.assertRaises(Failure):
            self.read()
        with self.assertRaises(Failure):
            self.write(revision(self.dav.file), self.game)
        self.assertNotIn('PUT', self.dav.history)

    def test_unconfirmed_write(self):
        self.dav.rewrite = True
        with self.assertRaises(Failure) as error:
            self.write(None, self.game)
        self.assertEqual(error.exception.status, 409)


if __name__ == '__main__':
    unittest.main()
