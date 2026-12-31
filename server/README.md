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
3. In GitHub, go to **Settings > Secrets and variables > Actions > Variables**. Set the **repository variable** `EXPO_PUBLIC_MEET_URL` to `https://YOUR-SERVICE.onrender.com`. The Android and iOS workflows embed this public address. Rebuild both apps. The app defaults to the production Render service if the variable is missing. Private notes remain usable without the variable.
4. For local or web builds set the same variable in the app root's `.env.local`. Run `npm install --legacy-peer-deps` at the app root to install native WebRTC and the Expo web packages and refresh the app lockfile. Use a fresh native development or release build, not Expo Go. Use `npm run web` to preview in a browser or `npx expo export --platform web` to build the web client. Serve the web client over HTTPS for microphone access. The Render service also serves app announcements.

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
- Use with trusted participants. A random 10-character code grants access. There is no account check or waiting room. Hosts can remove individual participants. End the room to revoke access. WebRTC peers can learn one another's network addresses. The server sees connection metadata. Private notes remain local. The app checks for messages on launch and foreground.
- In a class, up to 6 people including the teacher have direct audio connections to each other. In shared notes, up to 12 people including the host connect to the host for data only. These are initial limits, not measured capacity. Google public STUN is configured. No TURN service is included, so restrictive networks can block connections. No video is requested.
- Keep the app in the foreground. The signaling connection stays open for membership and session lifetime. A free service can wake slowly. Brief interruptions trigger automatic recovery. After a prolonged outage rejoin or host a new meeting. No automatic host handoff or offline merging.
- All pages of each notebook opened while presenting are shared. Returning to the library or pausing clears the guest canvas and leaves audio connected. Guests may keep copies. Use matching app versions for everyone.
- Host handwriting previews are throttled to one per 45 ms. The committed stroke replaces the temporary preview. Students can browse independently and tap the host page indicator to return. In Shared Notes guests can write and undo their own strokes on any shared page. Save a local copy checkpoints received pages to a separate editable notebook and flushes on leave. Browser storage quotas apply.
- PDF backdrops use rendered page images. Cropped images are skipped to avoid revealing the source. Uncropped images transmit the image file including any embedded metadata. Media has an 8 MiB encoded budget per page, and each framed message has a 12 MiB character limit. Very large pages or slow peers can disconnect. Web rendering uses the existing preview canvas and may differ from native.

## Meet safety operations

Roll out the updated app, website and server together. The current server requires a random installation ID and local block list on room previews and membership requests. Earlier clients must update. Use TLS outside local testing.

- A server-side display name check rejects some abusive language and contact links. Room previews reveal names to code holders. Only joined participants receive pseudonymous safety references. Neither the raw installation token nor a participant's block list is forwarded to another participant.
- Hosts can block and remove a participant. Guests who block someone leave the meeting. The app stores blocks locally and supplies them on subsequent room lookups and joins. Existing saved copies stay on recipients' devices. Clearing app data or switching devices changes the installation identity.
- A report writes a structured `meet-report` entry to the operator log. It contains the time, mode, reason and pseudonymous reporter and subject references. It excludes room codes, names, pages and audio. The report acknowledgement means the service received it. It does not indicate that a person reviewed it.
- Before launch, restrict log access, set retention, enable alerts for these events and assign an operator to review them promptly. Monitor the support address too. Prioritize immediate safety issues, review context, document decisions, handle appeals and avoid suspending users solely on the number of reports.
- For a verified suspension, add the subject reference to the comma-separated `MEET_BANNED_IDS` environment variable and restart the service. Restarts end active rooms. Remove the reference and restart to lift a suspension. Check enforcement on create, join and preview. Raw installation tokens must never be logged.
- Run the server tests with `NETWORK_TEST=1` for local WebSocket coverage. Before rollout also exercise the controls with two real devices, confirm delivery to the review queue and check that a blocked installation cannot re-enter under a different name.

## Announcements and release controls

Open [the local editor](../scripts/announcements.html) in a browser. It has no login or publishing credentials. Only the operator of the deployment can change the live rules. No device registration, push permissions or accounts are required. Messages appear inside the app. They do not wake a closed app.

### First deployment

1. Deploy the updated server and clients. Use the same production EXPO_PUBLIC_MEET_URL for all builds. The defaults contain no message or release restrictions. Increase the three-part version in package.json for each public release. It supplies the Expo config and what the app reports. Verify the installed binary matches before shipping.
2. For the deployed service, open [the announcement editor](https://ilovenotes.vercel.app/announcements.html) and select **Load live settings**. Edit the message, select **Copy JSON**, then [edit the policy on GitHub](https://github.com/Shawaiz788/ILOVENOTES/edit/announcements/public/app-policy.json). Replace the entire file and commit directly to the **announcements** branch. Keep it separate from main. No app build or server restart is required. Use a new message ID for every new announcement.
3. The default source is the public announcements branch. Never include private information. The service checks for changes on demand at most once per minute. Allow a few minutes for caches. If fetching fails it keeps the last valid policy in memory. Cold starts default to no restrictions. APP_POLICY_URL can override the source with another HTTPS JSON endpoint. APP_POLICY_JSON alone selects a static policy and disables fetching. Restarting the server ends active meetings.
4. Check GET /app/v1/android/0.1.0, /app/v1/ios/0.1.0 and /app/v1/web/0.1.0 on the service. The default response is {"notice":null}. Also test the newest version, an older supported version and an excluded one. Confirm there is no prompt for an up-to-date install with no announcement.

### Send a message or change supported versions

- Load the existing policy into the editor before making changes. Pick an audience, a unique ID such as welcome-1, a headline and plain text. Do not include sensitive data. This is public information. A dismissal is remembered per ID on that installation until app data is cleared. A fresh ID sends another announcement. Choose no announcement to withdraw it.
- For optional updates enter the latest version actually available in that store. For Apple add the numeric Apple ID from App Store Connect. Verify both store pages on devices first. The Android link targets com.ilovenotes.app. The app constructs store links locally.
- To **require** updating, enter the oldest supported release or list specific older versions to block. For example latest 1.10.0, minimum 1.2.0 and blocked 1.9.0 requires updates for versions below 1.2.0 and for 1.9.0. Others below 1.10.0 see a dismissible prompt once. Do this only after rollout to all affected countries and devices. Never lock users out of their only copy of a notebook on a device that cannot update.
- Save the generated JSON and publish it using the method above. To roll back, restore the previous file or use {} to clear everything. Check the endpoint again and tap **Check again** in a required prompt.
- The app checks on launch and when returning after a five-minute check interval. An active meeting defers prompts. A required update takes priority, followed by an optional update and then a notice. Optional prompts wait for the library. The app can still open offline on cold start. A confirmed required prompt stays until a new check clears it or the user installs an allowed release.
- The service checks declared versions on preview, create, join and resume. Unversioned clients cannot use Meet once any exclusion is active. This provides compatibility controls. It cannot authenticate a version, remotely disable pre-existing offline binaries or identify the owner of a device. For individual Meet suspensions use the safety process above.

### Connection checks

The app probes the signaling service and the ordered page channel during a meeting. Slow delivery, WebRTC disconnects and missing responses produce a temporary warning. A dropped socket retries for about 20 seconds. The server reserves the room seat for 22 seconds and checks a private session token and installation ID on return. Explicit leave and host removal revoke that seat. Resuming signaling retains the existing WebRTC channel when it survives. A failed peer connection, service restart or long outage can still require manual rejoining. Keep shared work saved. There is no offline merge.

Before shipping, use a host and guest on separate physical devices. Try airplane mode briefly and for over 30 seconds, switching Wi-Fi to cellular, saturated uploads during page transfer and a deliberate block during reconnect. Check that the same room survives a short interruption, warnings clear, ending releases the mic, and ordinary notebooks never display a connection warning.
