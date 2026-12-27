# Deployment

This is one always-on Node process. Static hosting alone cannot run the Socket.IO or streaming endpoints. The provided container/Caddy recipe is suitable for testing on one Linux host with an operator-supplied public hostname. Before broad release, load-test and tune infrastructure limits, relay cost, and fault handling for your actual concurrency.

1. Point a DNS hostname to a host you control. Allow inbound ports 80 and 443 and make sure Caddy can issue its certificate. Do not expose port 3000 directly in production.
2. Install Docker with Compose, put this source on the host, copy `.env.example` to `.env`, and set `SITE_DOMAIN`.
3. Run `docker compose up -d --build`. Use the HTTPS address, and check `curl -fsS https://YOUR_HOST/healthz`.
4. Test create/join with two people on different networks. Check socket stability and media seeking. Watch bandwidth, room capacity, idle cleanup, and timeouts. Configure edge protection and reasonable inbound connection caps when exposing the service publicly.
5. Save the link and send the access code separately. Per-browser limits are supplemented by socket-peer limits. Behind the provided reverse proxy those peer limits are shared across viewers, by design; the app does not trust spoofable forwarded addresses. Tune edge admission for your traffic before broadly opening access. Do not turn on full request logging or use a CDN that caches `/api/media/*`. HTTPS terminates at Caddy; the Node port remains internal.

To run without containers, use `npm ci`, `npm run build`, and `NODE_ENV=production PUBLIC_ORIGIN=https://YOUR_HOST npm start` behind a WebSocket-compatible TLS proxy. Keep the entire `/socket.io` and `/api` paths same-origin and avoid buffering media at the proxy. Proxy must preserve approved Origin and not inject CORS that broadens it. Don't run multiple app replicas behind the same proxy.

| Variable | Meaning |
|---|---|
| `HOST` | Listen address, use loopback for private local use, or bind to the internal container interface. |
| `PORT` | Node port, default 3000. |
| `PUBLIC_ORIGIN` | Exact external scheme + host + optional port. HTTPS for production; same origin only. |
| `NODE_ENV` | Set to `production` when deployed; use HTTPS and secure cookies. |
| `ROOM_IDLE_MS` | Idle room lifetime in milliseconds. |
| `RECONNECT_MS` | Time to reserve disconnected memberships in milliseconds. |

The only persistent Compose volumes hold Caddy configuration/certificates, not chat, codes, photos or videos. Restarting the app clears all rooms. TURN is not part of the delivered deployment because this implementation uses an authenticated application relay rather than WebRTC. The production host and traffic-related costs are the operator's responsibility.
