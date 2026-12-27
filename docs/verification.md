# Verification for this build

- Production TypeScript check and Vite build passed. The production Express server served the built SPA and direct room routes.
- Six protocol tests passed: URL validation; room access, host permissions, lock, shared timeline and chat; private high-offset byte ranges from a synthetic 3 GiB source; same-session reconnect; access-code rotation and chat disable; idle/empty-room cleanup.
- The Chromium browser smoke ran against the production build in three isolated browser contexts, including a 390 × 844 mobile viewport. It checked room creation and admission, a separate code, no horizontal mobile overflow, a generated WebM delivered to the guest via real HTTP 206 responses, synchronized play/pause/seek, chat, photo navigation and guest reload/session recovery.
- A second interactive Chrome check on the development build verified the invite, chat, 40-second local video sharing, play/seek and pause on both tabs, synchronized photo navigation, and restoring the current photo after a guest reload. It used generated video/photos, not external protected content.
- An npm production-dependency audit reported no known issues at the time of verification. This is not an independent security audit or a load test.

Not verified: physical phones, real Safari/Firefox, real multi-network latency or bandwidth, a full multi-gigabyte transfer, third-party YouTube playback/ads, or a public HTTPS deployment. The Docker/Caddy recipe is supplied for a compatible host, not a live service. Review the [real-device checklist](testing.md) before relying on this for a public launch.
