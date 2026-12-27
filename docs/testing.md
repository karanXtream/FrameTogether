# Testing

## Automated

- `npm test`: authenticated room create/join; separate code; server authority; room lock; real-time playback and updates; ephemeral chat; reconnect; HTTP range authentication and bounded slicing at a high offset in a synthetic 3 GiB file.
- `npm run typecheck` and `npm run build`: production TypeScript and Vite bundle.
- `npm run test:browser`: desktop and mobile viewport in isolated Chromium contexts. The test creates its own synthetic media with ffmpeg; it doesn't download movies or music. Install Chromium and ffmpeg and set `CHROMIUM_PATH` if Chromium is not at `/usr/bin/chromium`. The test starts a local server; public deployments or third-party accounts are not required.

## Release checklist (real devices)

1. Use the production HTTPS link, Firefox/Safari and real Android/iOS in separate networks. Verify invite copy, QR, deep link, code communicated separately, disabled chat, role changes, lock and blocked entry.
2. Use an authorized long H.264/AAC MP4. Join after playback starts, then seek far ahead. On a throttled connection, check buffering message and catch-up. Check resource utilization with multiple viewers; validate no application-side media/cache writes and no secrets in reverse proxy logs.
3. Test WebM and supported MOV. Check unsupported codecs and error recovery; don't mistake a supported extension for a decodable file. Try autoplay rejection, native volume, fullscreen, PiP where supported and device rotation.
4. Confirm explicit host end closes all guests; test temporary offline and reconnect, source reconnect within grace while the original tab remains open, host migration after timeout, and what happens when a source refreshes or locks the phone.
5. Try chat, message reactions, emoji, keyboard navigation, mobile overflow, a locked/full room, a kicked member, expiry and an idle server restart. Confirm file endpoints no longer serve bytes upon revocation.
6. Use an authorized public, embeddable YouTube video. Test late joins, blocked embeds, autoplay blocks, queue changes and ads on one client. Do not attempt to skip ads or to embed restricted content.
7. Before public traffic, run a representative load test against your own environment and account for bandwidth costs. Single-process chat and room state are intentionally not highly available.
