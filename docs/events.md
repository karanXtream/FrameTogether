# Protocol

Shared TypeScript definitions: [shared/protocol.ts](../shared/protocol.ts). The wire protocol accepts untrusted input; the server independently checks action shape, membership, permission and applicable bounds.

| HTTP | Use |
|---|---|
| `POST /api/session` | Issue or reuse the same-origin, account-free browser session cookie. Call before connecting Socket.IO. |
| `GET /api/media/{roomId}/{fileId}` | Request bytes of the current room's allowed file. Same browser's active membership and source availability are checked. No cookie/code in the URL. Supports an ordinary single `Range` request. |
| `HEAD /api/media/{roomId}/{fileId}` | Check permitted media metadata without fetching the body. |
| `GET /healthz` | Health check when deployed. |

| Client → server | Payload and effect |
|---|---|
| `room:create` | `{name}`; create, join as host, return state, member ID, resume token, and code. |
| `room:join` | `{roomId,name,code}`; check rate limit, code, availability and admission settings. |
| `room:resume` | `{roomId,memberId,resumeToken}`; restore membership after reconnect from the same session. |
| `clock:ping` | Acknowledge with server Unix time in milliseconds. |
| `room:action` | Discriminated union below. ACK is `{ok:true,code?}` or `{ok:false,error}`. |

Actions grouped by purpose:

- Media: `local`, `clear`, `restore`, `youtube:add`, `youtube:remove`, `youtube:select`, `youtube:next`, `suggestion:remove`.
- Synchronization: `playback` (absolute position, rate, playing and expected revision), `image`, `slideshow`.
- Social: `chat`, `typing`, `reaction`, `status`.
- Room authority: `permissions`, `kick`, `transfer`, `rotate`, `leave`, `end`.

| Server → client | Purpose |
|---|---|
| `room:state` | Authoritative room snapshot. It omits access code, cookies and resume credentials. |
| `room:closed` | Membership closed or revoked; clear local room credentials. |
| `room:reaction` | Transient emoji reaction and sender. |
| `media:read` | Sent only to the verified file source. Receives file ID and inclusive start/end, ACKs binary ArrayBuffer or null. |

The HTTP response includes `Accept-Ranges: bytes`, with `206` and `Content-Range` for successful partial responses. An invalid range is rejected; missing room authorization is not a file discovery interface. Do not log media bytes or invite codes.
