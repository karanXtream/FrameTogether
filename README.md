# FrameTogether

Private watch parties, without accounts. Invite a friend with a link and a separately shared code. Watch a supported video from your device, sync an embeddable YouTube video, or share a slideshow. Playback, chat, and permissions are controlled by the room.

## Run it

Use Node.js 22.18+ (Node 24 is recommended).

```sh
npm ci
npm run build
npm start
```

Open **http://localhost:3000**. For a meaningful local test, create a room in one browser profile, then open its link in a private window or a different browser profile with the access code. On the internet, both participants must use the same public HTTPS URL. Don’t send friends a localhost link.

For hot reload, run `npm run dev` and open the Vite URL it prints (usually **http://localhost:5173**). The development command starts both processes. Vite proxies `/api` and `/socket.io`. Set `API_PORT` if 3000 is already taken. A source on the same local network may be able to use the advertised LAN URL; remote parties need public HTTPS.

## What to expect

- **Local file:** Pick a browser-playable video, leave the original tab and device online, and start playback. Guests can play without downloading the full file first. For MKV, the host browser prepares an MP4 locally before sharing. It copies compatible H.264 video or converts video to H.264 and encodes the first audio track as stereo AAC. Subtitles and extra tracks are omitted. Large videos can take time and exceed browser memory. If conversion fails, the app tries native MKV playback. MP4/H.264 is a practical first choice; file extensions alone don’t guarantee codec support. Screen/file DRM is not bypassed. Share only media you are authorized to share.
- **YouTube:** Paste a link to a video that allows embedding. Each device uses YouTube’s own player, ads, controls, consent, and availability rules. Ads can temporarily desynchronize participants. YouTube traffic goes to Google.
- **Photos:** Select supported files for a room slideshow. Room settings, member status, playlist, chat and reactions do not use a persistent database.
- **Privacy:** The room URL contains no code. File data crosses the server in small chunks without being written to disk; this is not end-to-end encryption. Use a server you trust. An authorized participant can always save or record what they are allowed to see.

## Repository

```text
client/            Vite/React client and room UI
server/            Express, Socket.IO and authenticated byte-range relay
shared/            TypeScript room and message contracts
tests/             Protocol and browser integration checks
docs/              Architecture, event contract, deployment and QA
Dockerfile         Single-node production container
compose.yaml       Deployment with a public HTTPS Caddy proxy
```

- [Architecture and trade-offs](docs/architecture.md)
- [Socket.IO and HTTP contract](docs/events.md)
- [Deploy and configure](docs/deploy.md)
- [Testing checklist](docs/testing.md)
- [Verification results](docs/verification.md)

```sh
npm test
npm run build
npm run test:browser          # set TEST_MKV=1 to exercise MKV conversion; needs Chromium and ffmpeg; see testing.md
```
