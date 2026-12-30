"""Stateless same-origin WebDAV relay for a single game save."""

import base64
import hashlib
import http.client
import json
import os
import re
import socket
import socketserver
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlsplit

ORIGIN = os.environ.get('GAME_ORIGIN', 'https://hotpot.keita.cc')
DAV = 'dav.jianguoyun.com'
FOLDER = '/dav/Huoguo2D'
FILE = FOLDER + '/save.json'
MAX_SAVE = 3_900_000
MAX_REQUEST = 4_100_000
LOCKS = [threading.Lock() for _ in range(64)]
UPSTREAM = {401, 403, 404, 409, 412, 423, 429, 507}
LIMITS = {}
GATE = threading.Lock()


class Failure(Exception):
    def __init__(self, status):
        self.status = status


def admitted(ip):
    now = time.monotonic()
    with GATE:
        if len(LIMITS) >= 4096:
            for k in list(LIMITS):
                if LIMITS[k][-1] <= now - 60:
                    del LIMITS[k]
        if len(LIMITS) >= 4096 and ip not in LIMITS:
            return False
        q = LIMITS.setdefault(ip, deque())
        while q and q[0] <= now - 60:
            q.popleft()
        if len(q) >= 20:
            return False
        q.append(now)
        return True


def request_dav(auth, method, data=b'', conditions=None):
    path = FOLDER if method == 'MKCOL' else FILE
    headers = {'Authorization': auth, 'User-Agent': 'Huoguo2D/1.0', 'Accept-Encoding': 'identity'}
    if method == 'PUT':
        headers.update(conditions or {})
        headers['Content-Type'] = 'application/json'
    host = DAV
    # Do not forward Basic auth to signed download URLs.
    for _ in range(3):
        client = http.client.HTTPSConnection(host, timeout=9)
        try:
            client.request(method, path, body=data if method == 'PUT' else None, headers=headers)
            res = client.getresponse()
            if method == 'GET' and res.status in (301, 302, 303, 307, 308):
                target = urlsplit(res.getheader('Location', ''))
                host = target.hostname or ''
                if (target.scheme != 'https' or target.username is not None
                        or target.port not in (None, 443)
                        or not re.fullmatch(r'[A-Za-z0-9.-]+\.jianguoyun\.com', host)):
                    raise Failure(502)
                path = target.path + (('?' + target.query) if target.query else '')
                headers.pop('Authorization', None)
                continue
            if method == 'MKCOL' and res.status == 405:
                return b'', None
            if method == 'GET' and res.status == 404:
                return None, None
            if res.status not in (200, 201, 204):
                if res.status == 412:
                    raise Failure(409)
                raise Failure(res.status if res.status in UPSTREAM else 502)
            content = res.read(MAX_SAVE + 1)
            if len(content) > MAX_SAVE:
                raise Failure(422)
            return content, res.getheader('ETag')
        finally:
            client.close()
    raise Failure(502)


def validated(raw):
    try:
        save = json.loads(raw)
        if (not isinstance(save, dict) or save.get('version') not in (1, 2, 3)
                or not isinstance(save.get('tables'), list) or not isinstance(save.get('menu'), list)
                or not isinstance(save.get('totals'), dict)):
            raise Failure(422)
        return save
    except (ValueError, TypeError, RecursionError):
        raise Failure(422) from None


def revision(raw):
    return None if raw is None else hashlib.sha256(raw).hexdigest()


def sync(body, dav=request_dav):
    if not isinstance(body, dict):
        raise Failure(400)
    user = body.get('account')
    secret = body.get('password')
    op = body.get('op')
    if (not isinstance(user, str) or not isinstance(secret, str)
            or not 1 <= len(user) <= 254 or not 1 <= len(secret) <= 256
            or ':' in user or any(ord(c) < 32 for c in user + secret)
            or op not in ('read', 'write')):
        raise Failure(400)
    auth = 'Basic ' + base64.b64encode((user + ':' + secret).encode()).decode('ascii')
    if op == 'write':
        if 'base' not in body or not isinstance(body.get('save'), dict):
            raise Failure(400)
        payload = json.dumps(body['save'], ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
        if len(payload) > MAX_SAVE:
            raise Failure(413)
        validated(payload)
    # Serialize each account's read/compare/write sequence in the single service process.
    with LOCKS[hash(user.casefold()) % len(LOCKS)]:
        raw, etag = dav(auth, 'GET')
        rev = revision(raw)
        if op == 'read':
            return {'revision': rev, 'save': None if raw is None else validated(raw)}
        if rev != body['base']:
            raise Failure(409)
        conditions = {}
        if raw is None:
            dav(auth, 'MKCOL')
            conditions['If-None-Match'] = '*'
        else:
            validated(raw)
            if etag and re.fullmatch(r'"[ -~]{1,256}"', etag):
                conditions['If-Match'] = etag
        dav(auth, 'PUT', payload, conditions)
        confirmed, _ = dav(auth, 'GET')
        if confirmed != payload:
            raise Failure(409)
        return {'revision': revision(confirmed)}


class Relay(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def address_string(self):
        return 'local'

    def reply(self, status, body):
        content = json.dumps(body, allow_nan=False, separators=(',', ':'), ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(content)))
        self.send_header('Cache-Control', 'private, no-store, no-transform')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.end_headers()
        self.wfile.write(content)

    def do_POST(self):
        try:
            if (self.path != '/api/nutstore' or self.headers.get('Origin') != ORIGIN
                    or self.headers.get('X-Game-Sync') != '1'
                    or self.headers.get_content_type() != 'application/json'):
                raise Failure(403)
            length = int(self.headers.get('Content-Length', '0'))
            if not 1 <= length <= MAX_REQUEST:
                raise Failure(413)
            if not admitted(self.headers.get('X-Client-IP', 'local')):
                raise Failure(429)
            self.connection.settimeout(12)
            result = sync(json.loads(self.rfile.read(length)))
            self.reply(200, result)
            return
        except Failure as exc:
            status = exc.status
        except TimeoutError:
            status = 504
        except (ValueError, TypeError, RecursionError):
            status = 400
        except Exception:
            status = 502
        self.reply(status, {'status': status})


Stream = getattr(socketserver, 'UnixStreamServer', socketserver.TCPServer)


class Server(socketserver.ThreadingMixIn, Stream):
    daemon_threads = True
    active = threading.BoundedSemaphore(12)

    def process_request(self, request, client_address):
        self.active.acquire()
        super().process_request(request, client_address)

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.active.release()

    def handle_error(self, request, client_address):
        pass


if __name__ == '__main__':
    with Server(None, Relay, bind_and_activate=False) as server:
        server.socket.close()
        server.socket = socket.socket(fileno=3)
        server.serve_forever()
