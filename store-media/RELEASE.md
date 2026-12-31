# I Love Notes · Store release guide

The app supports iPhone, iPad and Android. The store builds keep both forms of Meet. The screenshots and videos in this folder are design drafts captured from the exported web app with fictional notebooks. No listings have been published.

## Verification status

- TypeScript passed. All 189 app tests and six signaling server tests passed, including real local WebSocket connections. Lint returned no errors and three existing import-order warnings in the media-path tests.
- A two-session browser check exercised meeting consent, a guest report, host removal and the offline privacy policy. Expo configuration inspection verified the microphone wording and Android permission exclusions. The public page is packaged for deployment.
- Expo exported the web app and both Android and iOS Hermes bundles. Metro used file-based resolution for the WebRTC dependency’s event-target-shim import. Check live audio in the signed builds.
- The local Android emulator build was stopped under memory pressure. No signed Android bundle or Xcode archive was produced. Verify native screens, release permissions, WebRTC, SDK privacy reports, page-size compatibility and device behavior before submitting.

## Before submitting

1. **Coordinate the Meet rollout.** Deploy the updated server and clients together. The new protocol requires a random installation identifier and block list. Old clients cannot enter rooms on the new service. New clients reject old rooms without moderation information. Schedule the change outside active meetings. Use one Render instance, verify the configured production URL and test two devices on different networks. The health endpoint alone does not test meetings. See [server operations](../server/README.md).
2. **Staff abuse review.** Route the structured `meet-report` events from restricted server logs to a monitored queue with alerts. Verify that a real report reaches the operator. Reports do not send email. Monitor shawaizali788@gmail.com separately. Define retention, access controls, urgent escalation, prompt review and appeals. Act on verified abuse, including suspensions via `MEET_BANNED_IDS`. Test the full process before inviting real users. Name filtering is limited. It does not inspect live audio, drawings or PDFs. Installation blocks can be bypassed by clearing data or changing devices. Assess moderation coverage with real users and appropriate safeguards before targeting minors.
3. **Publish the policy.** Confirm provider protections, log retention, support practices and the public email with the operator. Keep [the offline text](../features/settings/privacy.json) and [the public page](../public/privacy.html) in sync. The latter is included in the Vercel web export. Deploy and verify the production HTTPS URL ending in `/privacy.html` in a private browser without a login. Use the live page for privacy and support. Enter the email in Play Console. The developer and reviewer contact fields also need the owner's actual details.
4. **Complete the questionnaires.** Declare user interaction, live audio and user-generated content for ratings and audience selection. Review the Families or Kids rules if targeting children. Confirm the no-ads and no-purchases answers against the release. Complete export compliance for the actual encryption used by WebRTC and applicable distribution territories. There is no account creation or sign-in in this version. Revisit account deletion if accounts are added.
5. **Build signed releases.** Confirm ownership and availability of `com.ilovenotes.app`, the name and signing keys. Link the EAS project and initialize remote version counters above any previously uploaded versions. Use the production profile with `eas build --platform all --profile production` from an authenticated environment. This starts remote builds. The existing debug-signed APK and unsigned IPA workflows are for testing. Never upload those as production releases.
6. **Test on hardware.** Run the checklist below on TestFlight and a Play internal track. Confirm current store requirements again on upload day. Provide the review notes below and replace the draft media with native captures.

## Privacy worksheet

Complete [Apple App Privacy](https://developer.apple.com/app-store/app-privacy-details/) and [Google Data safety](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) separately. Do not claim that nothing leaves the device. Include all production SDKs and providers. Google requires consideration of ephemeral processing in the form. Apple uses its own collection and retention definitions.

| Data flow | What to verify |
| --- | --- |
| Personal notes, imported photos, camera images, PDFs | Stored locally by default. Check device backups, attachments, cache cleanup, trash and user-directed exports. |
| Update checks | On launch and foreground, Render receives the platform, app version and network address. Confirm access log retention. Dismissal history stays on device. Test the [release controls](../server/README.md#announcements-and-release-controls) against staging and keep blocks disabled until updates are widely available. |
| Meet and room previews | Display names, room codes, random installation identifiers, pseudonymous safety IDs, block lists, connection metadata and IP addresses. Review Render and STUN handling and retention. Names are visible to code holders. |
| Live content | Guest writing, shared pages, images and optional unmuted voice travel between participants via WebRTC. Guests may save copies. Assess user-directed sharing, audio, files and other user content under each store's definitions. |
| Safety and support | Reports record reason, time, mode and both safety IDs. The suspension list retains selected IDs. Review identifiers, customer support data, email and security purposes. Verify log access, retention and deletion. |

Review [Apple’s review guidelines](https://developer.apple.com/app-store/review/guidelines/) including 1.2, 2.1, 2.3 and 5.1, [Google’s user data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en), [UGC rules](https://support.google.com/googleplay/android-developer/answer/9876937?hl=en) and [photo permissions](https://support.google.com/googleplay/android-developer/answer/16558241?hl=en).

## Platform checks

- **Apple** — Build with [Xcode 26 or newer and an iOS 26 or newer SDK](https://developer.apple.com/news/upcoming-requirements/). Inspect the distribution archive, privacy report, required-reason API declarations, [third-party SDK manifests and signatures](https://developer.apple.com/support/third-party-SDK-requirements/) and camera, microphone and optional recent-photo prompts. Check iPad rotation, split view, pencil input, file handoff and cold launch from a PDF.
- **Android** — Submit a [signed Android App Bundle](https://support.google.com/googleplay/android-developer/answer/9859152?hl=en) with Play App Signing. Target [Android 16 / API 36 or later](https://developer.android.com/google/play/requirements/target-sdk). Inspect the final merged manifest and target level. Verify native libraries, especially WebRTC, React Native and Skia, for [16 KB page support](https://developer.android.com/guide/practices/page-sizes) in the release bundle. Test camera denial, Android's system picker, back navigation, edge-to-edge insets, rotation and tablet layouts. Check the Play pre-launch report.
- **Testing eligibility** — For [personal Play accounts created after November 13, 2023](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), keep at least 12 testers opted into a closed test continuously for 14 days and then apply for production access. Check account verification and any other requirements shown by each console.
- **Both** — Test creation, handwriting, undo, relaunch, offline editing, importing both samples, annotating, exporting and reading the resulting PDF, failed imports, storage pressure, trash and restoration. Check dark mode and larger system text. Verify that refusing optional permissions leaves personal notebooks functional. Test the privacy page, support link, meeting consent, name filtering, reporting, blocking, suspension, reconnection and saving copies on separate devices. Check that muting and leaving end microphone capture. Test video-free voice over Wi-Fi and mobile data.

## Media

Apple permits captions but requires the actual app in use. Google also requires accurate depictions. Check all device differences including safe areas, toolbars, fonts and rendering. The web app uses SVG while native builds use Skia.

| Folder | Contents |
| --- | --- |
| apple/iphone | Five 1290 × 2796 portrait layouts |
| apple/ipad | Five 2064 × 2752 portrait layouts |
| google-play/phone | Five 1080 × 1920 portrait screens |
| google-play | 512 × 512 icon, 1024 × 500 feature graphic and portrait video |
| samples | Original Botany and Astronomy PDF study sheets for repeatable captures |

For Apple, capture the released UI at the corresponding portrait aspect ratios. Open [the local framing tool](apple/frame-native-screenshots.html) in a browser, select the device and caption, then load a capture and save its PNG. Keep the fonts folder beside the tool. Check the crop. Apple needs at least one image in each required display group for this app. Consult [screenshot sizes](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) and [video specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications/).

The two silent videos are roughly 25 seconds. Use them as shot lists. Record the native app for Apple at 886 × 1920 output, H.264 High level 4.0 at 30 fps, with a target of 10–12 Mbps. Use actual screen footage and keep it between 15 and 30 seconds. Verify the final audio encoding if adding audio. For Google, capture the equivalent Android flow and upload the final video to YouTube as public or unlisted, with ads disabled and no age restriction. Enter the direct video URL in Play Console. [Google Play asset specifications](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en). Videos are optional on both stores.

## Suggested listing

**Name** — I Love Notes

**Apple subtitle** — Handwriting & PDF markup

**Play short description** — Write by hand, annotate PDFs and share a notebook live with classmates.

**Description**

Turn lecture slides into study notes. Import a PDF, highlight a passage, and sketch in the margins. Choose a fountain pen, ballpoint, brush or pencil and keep favorite colors close at hand.

Start a notebook with lined, grid, dotted, blank, Cornell or to-do paper. File notebooks in folders, star favorites and search by title. Personal notes work offline. Export selected pages as a PDF when you want to share a copy.

Meet lets you teach a live class with optional audio or write together in Shared Notes. Invite people you trust using a room code. Everyone can browse and save all pages of notebooks shared during the meeting. Meet needs an internet connection.

**Reviewer notes**

No account or payment is required. Select New notebook to try handwriting or Import PDF to annotate a file. Open Settings for Privacy policy and support. For Meet, use two devices, enter nicknames and accept the meeting rules. On one device select Host, then Start class or Share notes. On the second choose Join and enter the displayed code. Open a sample notebook on the host. Microphones start muted. In Meet the host can select Report or block, and guests can select Safety. Leave or end the session when finished.

