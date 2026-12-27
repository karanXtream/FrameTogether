# Architecture

## What changed and why

A local file path only works on the selecting device. WebRTC video tracks can share a live picture, but their viewers don't get native file seeking and independent buffering. A WebRTC data channel can deliver slices, but browsers generally need Media Source–compatible fragments, a custom file-fetch bridge, or a complete Blob to play arbitrary files. TURN would still use relay bandwidth. We use WebSockets to ask the source browser for the exact file bytes and a same-origin HTTP range endpoint for native playback. No preprocessing, persistent upload, transcoding, or filesystem path is involved.

```text
  host File (browser-selected; remains on device)
        ^                        | 256 KiB maximum per ACK
        | media:read             v
  Node / Socket.IO        authenticated HTTP byte-range relay
        |                        |
        | room snapshots         v
        +----------------> guest <video> / <img>

  YouTube: independent official player on each device;
  the server coordinates media ID + playback state, not video bytes.
```

## 1. Rooms and access

The server keeps a single in-memory room registry and bounded collections. A new browser receives an opaque HttpOnly cookie. Room IDs, membership resume credentials and separate room codes use secure random generation; the raw code is returned only to the host on creation or rotation. Room actions are authorized server-side against the current socket/member/role. Private byte requests also require an active member connected from the same browser session, not merely a knowledge of the URL.

A room has an authoritative host, independent local file ownership, membership, recent chat, pending suggestions, queue, one selected media source, shared playback, permissions and expiry. Revocation, explicit leave and host termination interrupt future delivery; already received bytes cannot be recalled. Closing/expiry evicts working state. A room defaults to six seats and can be configured for two to eight; it retains up to 55 recent messages. A hard six-hour lifetime applies even to active rooms. Separate tabs with the same browser cookie share the browser's trust boundary but have separate membership resume credentials.

## 2. Playback and time

The source of truth is the most recent accepted `position`, `playing`, `rate`, server timestamp and playback revision. While playing, each client projects the target using the estimated server clock and rate. Shared controls request explicit absolute state; only the server commits it. Stale commands and unknown roles are rejected. Receivers don't publish their synchronized media events back to the server. Significant drift triggers a correction; ordinary jitter, decoder timing, different refresh rates, buffering, background throttling and ads still prevent frame-perfect synchronization. Audio comes from each user's local player; volume and mute are personal.

Colocated media controls aren't a substitute for permission checks. The official YouTube player remains visible and usable as required by YouTube. Native browser/YouTube controls vary and a viewer may be able to change their **local** player; an unauthorized change does not commit shared state.

## 3. Streaming and resources

A member's built-in browser player uses `Range: bytes=...` on the authenticated media endpoint. The Node process calls the source socket with a bounded interval. The source reads only that interval via `File.slice` and returns a binary ACK. It responds with ordinary HTTP byte range headers and honors response backpressure before pulling more. Range and sender validation, concurrent request limits and timeouts keep stalled or unauthenticated clients from monopolizing the relay. The data is in memory only while in transit. The host may select one video up to 4 GiB or at most 15 images (up to 12 MiB each and 90 MiB total). Try a seek into the middle of a long file: it pulls reads around the seek target rather than requiring the beginning to finish downloading.

A good experience still depends on source upload speed and guest network speeds. With multiple guests the source sends separate requested data for each viewer, and the relay has corresponding ingress/egress. Slow viewers buffer individually; a host may pause the whole room manually. WebM, MP4, supported MOV and images work only when the source and recipient browsers support the bytes/codecs. For MP4, moving metadata up front with `ffmpeg -c copy -movflags +faststart` can improve startup. Remote autoplay may require a tap; fullscreen/PiP may require user gestures and vary with the browser. Mobile screen locks/backgrounding can suspend the source tab.

## 4. Reconnection and host handoff

Temporary socket loss reserves the membership briefly. The same browser and tab can resume with its membership credential. The source may restore the media after reconnecting if its tab still has the original File handles in memory. Refreshing a source tab loses those handles, and host transfer cannot copy or magically migrate a file: the new host can choose new media. Remote playback does not have a backup file source. An unavailable local source pauses the session; never presume the previous file can be recovered. YouTube is independent of a media sender.

## 5. Scaling responsibly

One instance owns all rooms; restart or rolling replacement clears every active session. Do not configure autoscaling across replicas for this build. For multiple instances, use room-ID routing or a coordinator that assigns each room to a process and routes HTTP media and WebSocket connections for it to that process. A Socket.IO adapter alone does not migrate the local file owner socket, HTTP relay requests, rate limits or authority. Use capacity limits at the edge, add observability without payload logs, and decide whether session continuity is required before introducing external storage. No Redis or TURN are required for this relay architecture.

References: [HTTP range requests](https://www.rfc-editor.org/rfc/rfc9110.html#name-range-requests), [Socket.IO delivery guarantees](https://socket.io/docs/v4/delivery-guarantees/), [YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference).
