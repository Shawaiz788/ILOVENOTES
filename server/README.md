# I Love Notes Meet

The Node service keeps active room membership in memory and forwards WebRTC offers, answers and ICE candidates. It has no database, media forwarding, account system or notebook storage. Keep it on **one instance**. Restarting or deploying the service ends existing sessions.

## How Meet connects

| Route | Purpose |
| --- | --- |
| `GET /health` | Returns `ok` when the process is running. This does not test peer connectivity. |
| `/meet` | WebSocket for creating and joining rooms, membership events, and WebRTC negotiation. |

The host creates a room and shares a 10-character code. The app converts the configured HTTPS origin to a secure WebSocket URL and adds the meeting path. The server holds display names in room memory. A one-shot `preview` request with the 10-character code returns the mode, capacity, names and host marker. It never adds a peer or opens a media connection. Redeploy the server to enable previews. Older clients appear as Host or Guest. Microphone permissions, page snapshots and handwriting updates travel over the peer data channels. Participants who opt in save copies on their own devices.

For user instructions, see [Meet in the app guide](../README.md#meet).

## Deploy on Render

1. Push the project with the root `render.yaml` and the `server/` directory. In Render, create a Blueprint from the repository. Alternatively create a Node web service with root directory `server`, build command `npm ci --omit=dev`, start command `npm start`, and health check `/health`. Use Node 22 or later.
2. Visit `https://YOUR-SERVICE.onrender.com/health`. It should return `ok`. The service uses Render's PORT and accepts secure WebSockets at `/meet`.
3. In GitHub, go to **Settings > Secrets and variables > Actions > Variables**. Set the **repository variable** `EXPO_PUBLIC_MEET_URL` to `https://YOUR-SERVICE.onrender.com`. The Android and iOS workflows embed this public address. Rebuild both apps. Meet requires the build variable and never prompts for a server. Private notes remain usable without the variable.
4. For local or web builds set the same variable in the app root's `.env.local`. Run `npm install --legacy-peer-deps` at the app root to install native WebRTC and the Expo web packages and refresh the app lockfile. Use a fresh native development or release build, not Expo Go. Use `npm run web` to preview in a browser or `npx expo export --platform web` to build the web client. Serve the web client over HTTPS for microphone access. The Render service serves signaling only.

## Run locally

From the repository root, run the following commands.

```sh
npm ci --prefix server
npm test --prefix server
npm start --prefix server
```

For a same-computer test, put `EXPO_PUBLIC_MEET_URL=http://localhost:10000` in the app root's `.env.local` and restart Expo. Use the deployed HTTPS address for physical devices. The client only accepts insecure WebSockets on localhost or 127.0.0.1.

## Verify

- Set `NETWORK_TEST=1` when running the server tests to exercise real loopback connections instead of in-memory sockets. The **Meet checks** GitHub Actions workflow does this and exports the web build. Run it using workflow_dispatch after pushing.
- Use separate devices or separate browser profiles to avoid sharing browser storage. Start class, share the code, join muted, unmute both ways, then deny microphone access and check listening still works. Check leaving and ending. Test a late join after handwriting, erasing, adding a page and changing notebooks. Check the library and manual pause both clear the guest page.
- Check that both names appear on the host's participant list. Disable one student's mic, verify others can still speak, then restore permission and check the student stays muted. Repeat for the whole class.
- Have the host draw a long stroke. Verify it appears before pen lift and becomes a single permanent stroke afterward. Scroll away on the guest device and check the host page button returns to the outlined page.
- Choose **Save a local copy** on one guest. Leave, reopen the app offline and check that the received pages are editable. Verify that another guest who opted out has no new notebook.
- Start Share notes on a disposable notebook. Draw concurrently, undo each guest's own stroke and reopen the host's notebook to check persistence. Test phone portrait/landscape, iPad split view and desktop resize, including the keyboard over the join form.

## Operating limits

- Display names are saved on the device, sent to the server and visible to anyone with the code. They are unverified. In class, audio starts muted. Hosts can disable or restore speaking permission individually or for everyone currently connected. Restoring permission leaves the mic off.
- Use with trusted participants. A random 10-character code grants access. There is no account check, waiting room or individual removal. End the room to revoke access. WebRTC peers can learn one another's network addresses. The server sees connection metadata. No connection is made for regular private note-taking.
- In a class, up to 6 people including the teacher have direct audio connections to each other. In shared notes, up to 12 people including the host connect to the host for data only. These are initial limits, not measured capacity. Google public STUN is configured. No TURN service is included, so restrictive networks can block connections. No video is requested.
- Keep the app in the foreground. The signaling connection stays open for membership and session lifetime. A free service can wake slowly. Rejoin after a lost connection. No automatic host handoff or offline merging.
- All pages of each notebook opened while presenting are shared. Returning to the library or pausing clears the guest canvas and leaves audio connected. Guests may keep copies. Use matching app versions for everyone.
- Host handwriting previews are throttled to one per 45 ms. The committed stroke replaces the temporary preview. Students can browse independently and tap the host page indicator to return. In Shared Notes guests can write and undo their own strokes on any shared page. Save a local copy checkpoints received pages to a separate editable notebook and flushes on leave. Browser storage quotas apply.
- PDF backdrops use rendered page images. Cropped images are skipped to avoid revealing the source. Uncropped images transmit the image file including any embedded metadata. Media has an 8 MiB encoded budget per page, and each framed message has a 12 MiB character limit. Very large pages or slow peers can disconnect. Web rendering uses the existing preview canvas and may differ from native.
