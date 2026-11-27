# Living Cinema — MERN Watch Spaces

A warm, cinematic watch-party app built on the **actual uploaded Living Cinema project**, not a replacement UI. *Couchlight* remains a **working name**, not a cleared public brand.

## Quick start on Windows (one command to launch both apps)

You need **Node.js 20.19+ or 22.12+** and **MongoDB Community Server or MongoDB Atlas**.

1. Extract this project and open its main folder in VS Code (the folder that contains the **root `package.json`**).
2. **Only once**, install both sets of dependencies from a PowerShell terminal in the main folder:

   ```powershell
   npm run setup
   ```

3. Create `server/.env` from `server/.env.example`. Fill in a MongoDB connection string and a private JWT secret. You can use your *existing* working `server/.env` instead; do not overwrite it needlessly. To generate a secret:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

4. Run MongoDB if you're using a local installation (`Get-Service MongoDB` in PowerShell to check), or provide an Atlas connection URL.
5. Stop any previous Vite or backend terminals first to free ports 5173 and 4000. **From the root folder**, launch everything with just:

   ```powershell
   npm run dev
   ```

6. Open **http://localhost:5173**. Backend health check: **http://localhost:4000/api/health**. The same terminal shows logs for both services. Press **Ctrl+C once** to stop both.

**Do not run `npm run dev` from inside `client` or `server`** if you want both to launch together.

### Why the frontend and backend now connect

`client/vite.config.js` proxies `/api` and `/socket.io` to the Express server on port 4000. Frontend requests use relative URLs, so no `VITE_API_URL` is needed and browser CORS/localhost conflicts are avoided. Existing `client/.env` values aren't needed; delete the old `VITE_API_URL` setting if it points somewhere else.

## Try a real two-browser watch party

1. Open the app in your normal browser. Create an account or choose **Continue as a guest**.
2. Go to Discover → **Create a room**, choose a name and mood.
3. Use **Invite** in the room to copy the link.
4. Open that link in an **incognito window**, enter as a separate guest/user. The two windows must have distinct sessions. `localhost` invite links only work on the same computer; friends on other computers need a reachable network/deployed URL.
5. Type messages in **Chat** and click emoji reactions. Both browsers should see them.
6. As host, click **Play** in the room and seek to another point. The second browser follows automatically. If autoplay is blocked, click **Tap to enable playback** on the participant's browser.
7. As host, switch on **Allow participant sharing**. In the other browser, click **Share my screen**, then choose the window or tab the browser permits you to share.
8. Try the AI tab with **Who is this?** after 23 seconds in the original Afterglow clip. The answer is grounded in timeline metadata and cites the source.
9. As host, click **Start group vote** to open the pre-authored subtitle-line vote. **Recap** reads accumulated session activity from MongoDB.

## How the files are organized

```text
living-cinema/
  package.json             # root-level dev and setup commands
  scripts/dev.mjs          # start and stop BOTH servers
  scripts/setup.mjs        # install client + server dependencies
  server/
    server.js              # Express, MongoDB, auth, rooms, Socket.io events
    lib/logic.js           # testable playback and timeline rules
    .env.example           # configuration template, not secrets
  client/
    vite.config.js         # /api and /socket.io proxy
    src/
      App.jsx              # routes to live pages
      lib/api.js           # shared fetch/refresh-token helper
      context/DemoContext.jsx # account and room context (historical file name)
      pages/LiveRoom.jsx   # real multiplayer room, playback, reactions, AI, vote
      hooks/useScreenShare.js # WebRTC screen capture and signaling
      pages/Dashboard.jsx # create/join rooms and movie shelves
      components/RealMovieShelf.jsx # TMDB genre images when configured
      pages/Auth.jsx      # actual register/login/guest endpoints
      pages/Onboarding.jsx # 3-step genre/language preferences
      pages/Admin.jsx     # restricted timeline JSON uploader
      pages/Room.jsx      # old local-only demo (not routed)
      styles.css           # existing theme + live components
  tests/                   # metadata and server logic tests
  docs/DEBUG_REPORT.md     # audit findings and known limitations
```

## Real film artwork (optional key)

Get a TMDB API **Read Access Token** in your TMDB account and add it as `TMDB_TOKEN` in `server/.env`. The server (not the browser) calls TMDB and caches its movie artwork by genre for 15 minutes. Without the key, the original six illustrations remain visible. A real movie poster **does not include streaming rights**. Include TMDB's official attribution/logo if you publish this project.

## What is fully implemented vs. still limited

| Feature | Current implementation | Remaining limitation |
| --- | --- | --- |
| Account sessions | MongoDB users, scrypt password hashing, signed short-lived access JWT, rotating HTTP-only refresh cookie, guest sessions | No password reset/email verification or external auth provider |
| Rooms + chat | Server-generated invites, live presence, persisted chat, server-enforced host controls | Load testing and production rate limiting still needed |
| Video sync | Host-authoritative playback, periodic drift correction, direct MP4/WebM/HLS | Browser autoplay rules; performance targets not yet benchmarked |
| Screen share | Browser `getDisplayMedia` + WebRTC signaling through Socket.io, host permission | Requires HTTPS outside localhost; STUN-only may fail behind NAT; TURN/SFU required for scale |
| AI | **Server-side retrieval-grounded** answers restricted by the room's current time, source IDs, timeline trivia | Deterministic metadata Q&A, **not yet a hosted generative LLM** |
| Voting | Host starts a 15-second vote over pre-authored subtitle line choices, live tallies and results | Does not dynamically splice third-party video files |
| Movies | Original artwork fallback; optional TMDB backdrops by genre | Artworks aren't playable streams or license to watch movies |
| Admin | Admin-only timeline JSON upload with schema checks and preview | Admin account promotion is a manual local development action |
| Recap | Server counts chat/reactions, AI questions, trivia, room duration | Downloadable PNG recap with persisted counts, not a generated video highlights reel |
| Recommendations | Genre-preference ranking with user interaction endpoint | No trained collaborative filtering model or precision benchmark yet |

**For a local admin account:** register normally, then using your trusted MongoDB admin tools, update that user record in the `users` collection to set `role: 'admin'`. Do not expose an unrestricted admin-signup HTTP route.

## Run checks

```powershell
npm test
npm run build
```

`npm test` validates deterministic metadata, spoiler protection, playback anchors, supported media URLs and timeline schemas. The app should also be tested on two actual browsers with a running MongoDB instance before you present it as fully validated.

## Safety and deployment notes

- Never commit `.env` or secrets. The ZIP you uploaded contained `.env` files; they are **intentionally excluded** from this returned ZIP. Rotate passwords/tokens if you have shared the original ZIP more widely.
- Sharing a browser tab is user-controlled. Protected sites, DRM video, or copyrighted movies are not bypassed by this app. Only share content you have permission to distribute.
- The current design is a local/staging single-server setup, not a hardened public internet service. Use HTTPS, a TURN service, a production session store, input/rate limiting, privacy documents and proper load/security testing before deployment.
