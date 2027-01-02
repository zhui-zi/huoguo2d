# Nutstore relay

The client sends same-origin JSON requests to `POST /api/nutstore`. Serve the game and relay behind HTTPS. The relay uses Python 3 and the standard library, one process and a systemd-activated Unix socket. The supplied units and Nginx location target the hosted 1Panel layout.

## Deployment

1. Choose a private directory outside the static root for `nutstore.py` and the socket. Adjust `ExecStart`, `ListenStream` and `SocketGroup` for the host and web server. If Nginx runs in a container, bind-mount that directory and use the container path in `proxy_pass`.
2. For another origin, set `Environment=GAME_ORIGIN=https://your-host.example` in the service section. Match scheme and host exactly, without a trailing slash. Adjust the in-game privacy notice for the actual hosting path.
3. Install both unit files under `/etc/systemd/system/`. Run `systemctl daemon-reload` and `systemctl enable --now huoguo2d-sync.socket`. Restart the service after changing the Python file.
4. Include `nutstore.conf` in the HTTPS server block, run `nginx -t`, then reload Nginx. Forward the original Origin header. Keep request bodies, app passwords and responses out of logs, caches and diagnostic captures.
5. Run `python3 -B -m unittest discover -s server -v` from the repository root. The tests use local fixtures. Check the live route with an empty JSON body, the configured Origin and `X-Game-Sync: 1`. It should return 400 with `Cache-Control: private, no-store, no-transform` and make no upstream request.

## Data flow

By default the browser holds credentials in memory for the active page. Remembered sign-in requires a secure context, Web Crypto and IndexedDB. The browser stores the encrypted account and app password with a non-extractable AES-GCM key in IndexedDB. Local storage holds a random record ID, the periodic upload preference and the last common revision and local digest. None of these fields is part of a save. Anyone with access to the browser profile or the ability to run same-origin code can use a remembered login. Use it only on a trusted device.

The origin relays credentials over HTTPS to `dav.jianguoyun.com`. The relay has no account database or save directory. It only reads and writes `/dav/Huoguo2D/save.json` and creates its parent collection when necessary.

Writes compare the previously read file revision, use conditional requests where supported and verify the uploaded bytes. An in-process lock serializes saves per account. Run a single service process. Other writers outside the relay can bypass this lock. A changed revision returns 409. A network timeout during an upload requires a fresh read before retrying.

Allow outbound HTTPS and DNS. The service limits request size, concurrency and requests per forwarded client address. The static release archive contains only the client.
