<p align="center">
  <img src="assets/icon.png" alt="" width="92">
</p>

<h1 align="center">I Love Notes</h1>

<p align="center">
  Write by hand, annotate PDFs, and share a notebook live with classmates.<br>
  Personal notebooks work offline on iPad, iPhone, and Android. A web preview is available.
</p>

<p align="center">
  <a href="#writing-tools">Writing tools</a> &nbsp;·&nbsp;
  <a href="#meet">Meet</a> &nbsp;&middot;&nbsp;
  <a href="#builds">Builds</a> &nbsp;·&nbsp;
  <a href="#run-locally">Run locally</a> &nbsp;·&nbsp;
  <a href="#inside-the-project">Inside the project</a>
</p>

![Dark editor showing a hand-drawn leaf with labeled veins, highlighted headings, and favorite pens](docs/previews/editor.png)

| Notebook library | PDF annotation |
| :---: | :---: |
| [![Dark library with folders, favorites, and notebook previews](docs/previews/library.png)](docs/previews/library.png) | [![Light editor with lecture slides, a highlighted passage, and handwritten annotations](docs/previews/pdf.png)](docs/previews/pdf.png) |

<p align="center">
  <em>All three previews are <a href="docs/previews/">HTML mockups</a> with sample notes. Select an image to see the details.</em>
</p>

## Writing tools

- **Find your pen.** Switch between fountain pen, ballpoint, brush, and pencil. Adjust thickness and stabilization, then keep your favorite tools on the floating toolbar.
- **Draw a diagram.** With Hold to Snap enabled, draw a rectangle and pause with the tip down. Slide sideways to adjust its width or vertically to change its height before lifting.
- **Cross out a mistake.** Scribble to Erase defaults to **Mostly covered**, which requires covering at least 60% of a stroke. Choose **Touched** to erase on contact or **Radius** to include nearby strokes.
- **Rearrange a page.** Use a freehand, rectangular, or square lasso to select and move ink. Add images, stickers, shapes, or tables alongside your writing.
- **Walk someone through a page.** Set the laser pointer’s width and choose whether the trail starts fading while you draw or after you lift the pen.

## From lecture to revision

Import a PDF and write directly on its pages. When you want to share just the worked examples, choose **Custom Range** in the PDF export menu and enter a range like `1-3, 5`.

Keep notebooks in nested folders, star the ones you use most, and search by title. Switch between **Framed**, **Cover**, and **Page** previews, or use the list view for a compact library. On iOS and Android, SQLite stores notebook details and the file system holds page content. The web preview uses browser storage. Clearing site data removes local browser copies.

## Meet

Open **Meet** from the library or editor. Enter a nickname and accept the meeting rules before hosting or joining. Use **Report or block** as a host or **Safety** as a guest. You can change your nickname before your next session.

| Mode | Choose | Who can write? | Audio | Room size including host |
| --- | --- | --- | --- | --- |
| Live Classroom | **Start class** | Teacher only | Two-way, everyone starts muted | 6 |
| Shared Notes | **Share notes** | Everyone, on any shared page | None | 12 |

**Host a session.** Select **Host**, then **Start class** or **Share notes**. Send the generated 10-character code to people you trust. Open a notebook to share it. In a class, students can unmute by default. Open the participant list to disable microphones individually or for everyone currently connected. Restoring permission lets students unmute themselves.

**Join a session.** Select **Join** and enter the code. Anyone with the code can preview the host, display names and room size before selecting **Join meeting**. Refresh the list to check for changes. Watch strokes appear as the host writes. Scroll independently, look for the green border around the host's page, or tap the host page number to jump back. In Shared Notes, you can undo your own strokes on the page you're viewing.

**Rejoin.** After leaving or disconnecting, select **Rejoin** on the Join tab. The app remembers only the last room you successfully joined on this device. The host must still be connected. Choose **Use another code** to switch meetings.

**Keep a copy.** Choose **Save a local copy** before joining or during the session. Each shared notebook becomes a separate editable notebook in your library. The app saves received changes periodically and finishes pending saves when you leave. Copies stop updating after the session.

> [!IMPORTANT]
> While presenting, **every page of each notebook you open** is visible to guests and can be saved. Pause page sharing before opening private material. Returning to the library clears the shared view but keeps class audio connected. Ending the session cannot recall saved copies.

Meet needs an internet connection and the host must stay connected. WebRTC carries notebook data and optional audio directly between devices. There is no video or screen sharing. Some school or office networks may block direct connections. See the [server guide](server/README.md) for setup and limits.

## Store release

For one-time messages and optional or required updates, open the [local editor](scripts/announcements.html) and follow the [publishing guide](server/README.md#announcements-and-release-controls). Meet checks for slow connections only during a session and retries brief signaling interruptions automatically.

See the [submission checklist and listing drafts](store-media/RELEASE.md), [screenshot contact sheet](store-media/overview.png) and [Meet safety operations](server/README.md#meet-safety-operations).

## Builds

Open a successful GitHub Actions run and look under **Artifacts**. If the artifact is still available, download and extract its ZIP file.

| Workflow | Artifact | Contents |
| --- | --- | --- |
| [Android APK](https://github.com/Shawaiz788/ILOVENOTES/actions/workflows/build-android-apk.yml) | `ILoveNotes-android-apk` | `ILoveNotes.apk` for ARM devices |
| [Unsigned iOS IPA](https://github.com/Shawaiz788/ILOVENOTES/actions/workflows/build-unsigned-ipa.yml) | `ILoveNotes-unsigned-ipa` | `ILoveNotes-unsigned.ipa` for iPhone and iPad |

The [Meet checks workflow](https://github.com/Shawaiz788/ILOVENOTES/actions/workflows/meet-checks.yml) runs the app and server checks and produces the meet-web-preview web export.

The iOS build requires signing before it can be installed on a device.

## Run locally

Use **Node.js 22** and npm. The app includes a [native PDF renderer](modules/pdf-page-renderer/), so it needs an Expo development build. Expo Go lacks this module.

```sh
git clone https://github.com/Shawaiz788/ILOVENOTES.git
cd ILOVENOTES
npm install --legacy-peer-deps
```

### Configure Meet

To enable meetings, create `.env.local` in the project root before starting Expo or creating a build.

```dotenv
EXPO_PUBLIC_MEET_URL=https://ilovenotes-meet.onrender.com
```

The address is public and bundled at build time. For GitHub Actions, set the same repository variable. Users only enter their name and room code. The app defaults to the Render address above if the variable is empty.

### Web preview

Run `npm run web` for local development or `npm run build:web` to generate `dist/` with the first-visit tour and startup loader. The tour runs in the exported HTML before Expo starts. Vercel caches hashed JavaScript for a year and revalidates HTML on each visit. To replay the tour, remove only `ilovenotes.tour.v1` from localStorage. Serve the export over HTTPS for microphone access. The browser uses an SVG canvas for paper and ink. Imported PDF files stay in IndexedDB and render locally with the bundled PDF.js viewer. Notebook metadata and ink use localStorage. Clearing site data removes both. If an older import opens as a blank placeholder, import the original PDF again.

### Browser backups and offline use

In **Settings → Browser backup**, choose **Download backup** to save a private, unencrypted `.ilnbackup` file. It contains active notebooks, editable pages, folders and their original PDFs. Store it somewhere safe outside the browser. Trash, preferences and Meet identities are excluded. **Restore backup** adds new copies without replacing existing notebooks. Close other tabs of the app first and only open files you trust.

To reopen the site without a network connection, visit **Settings → Offline access** while online and select **Enable offline access**. Wait for **Ready for offline use**. The app stores a copy of its interface and PDF viewer in the browser. It never places notebook data, Meet traffic or announcements in the offline app cache. Clearing site data removes the local library and offline access. Meet still needs a connection.

### Deploy the web app to Vercel

1. Import the GitHub repository into Vercel and select `main` as the production branch.
2. Keep the root directory at the repository root. The included `vercel.json` configures the Expo export, dependency install and client-side notebook routes.
3. Select Node.js 24.x in the project build settings.
4. Add `EXPO_PUBLIC_MEET_URL=https://ilovenotes-meet.onrender.com` under Environment Variables for Production and Preview.
5. Deploy. Subsequent pushes to `main` trigger new production deployments when automatic Git deployments are enabled.

The website is hosted on Vercel while the signaling server remains on Render. Notebook storage is local to each browser origin, so notebooks created on localhost do not automatically appear on the hosted website. Export important local notebooks before changing origins.

### Native apps

Build once for your target platform with a simulator, emulator, or device ready.

| Platform | Local tools | Build and launch |
| --- | --- | --- |
| Android | Android Studio, Android SDK, JDK 17 | `npm run android` |
| iOS | macOS, Xcode, CocoaPods | `npm run ios` |

For later sessions, run `npm start` and open the installed development build. Rebuild after changing native code or adding a native dependency.

## Inside the project

| Area | Where to start |
| --- | --- |
| Navigation and screens | [Expo Router routes](app/) · [Library](features/library/) · [Editor](features/editor/) · [Settings](features/settings/) |
| Handwriting | [Gesture handling](engine/gestures/) · [Ink processing](engine/ink/) · [Skia rendering](engine/rendering/) |
| Documents | [PDF import and export](features/pdf/) · [Native page renderer](modules/pdf-page-renderer/) |
| Collaboration | [Meet UI and WebRTC](features/meet/) &middot; [Signaling server](server/) &middot; [Render configuration](render.yaml) |
| Local data | [Database](data/db/) · [File storage](data/storage/) |

To check a change locally, run the TypeScript, Jest, and lint checks.

```sh
npm run typecheck
npm test -- --runInBand
npm run lint
npm ci --prefix server
npm test --prefix server
```

For [bug reports](https://github.com/Shawaiz788/ILOVENOTES/issues), include the device, OS version, and steps to reproduce. For handwriting issues, also include the stylus, selected tool, and zoom level.

## License

The bundled [PDF.js viewer and worker](public/pdfjs/) are Mozilla PDF.js 3.11.174 under the [Apache 2.0 license](public/pdfjs/LICENSE).

The app source is available here for review. An open-source license has not been selected yet. Please ask the maintainer before reusing or redistributing the code or artwork.
