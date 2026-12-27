<p align="center">
  <img src="assets/icon.png" alt="" width="92">
</p>

<h1 align="center">I Love Notes</h1>

<p align="center">
  A local-first notebook for handwriting, sketching, and marking up PDFs.<br>
  Built for iPad, iPhone, and Android with React Native, Expo, and Skia.
</p>

<p align="center">
  <a href="#writing-tools">Writing tools</a> &nbsp;·&nbsp;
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

Keep notebooks in nested folders, star the ones you use most, and search by title. Switch between **Framed**, **Cover**, and **Page** previews, or use the list view for a compact library. Notes are stored locally on the device using SQLite and the file system.

## Builds

Open a successful GitHub Actions run and look under **Artifacts**. If the artifact is still available, download and extract its ZIP file.

| Workflow | Artifact | Contents |
| --- | --- | --- |
| [Android APK](https://github.com/Shawaiz788/ILOVENOTES/actions/workflows/build-android-apk.yml) | `ILoveNotes-android-apk` | `ILoveNotes.apk` for ARM devices |
| [Unsigned iOS IPA](https://github.com/Shawaiz788/ILOVENOTES/actions/workflows/build-unsigned-ipa.yml) | `ILoveNotes-unsigned-ipa` | `ILoveNotes-unsigned.ipa` for iPhone and iPad |

The iOS build requires signing before it can be installed on a device.

## Run locally

Use **Node.js 22** and npm. The app includes a [native PDF renderer](modules/pdf-page-renderer/), so it needs an Expo development build. Expo Go lacks this module.

```sh
git clone https://github.com/Shawaiz788/ILOVENOTES.git
cd ILOVENOTES
npm install --legacy-peer-deps
```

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
| Local data | [Database](data/db/) · [File storage](data/storage/) |

To check a change locally, run the TypeScript, Jest, and lint checks.

```sh
npm run typecheck
npm test -- --runInBand
npm run lint
```

For [bug reports](https://github.com/Shawaiz788/ILOVENOTES/issues), include the device, OS version, and steps to reproduce. For handwriting issues, also include the stylus, selected tool, and zoom level.

## License

The source is available here for review. An open-source license has not been selected yet. Please ask the maintainer before reusing or redistributing the code or artwork.
