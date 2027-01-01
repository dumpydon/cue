# Cue for Windows • 0.4.18

[Windows installer](https://cue.dumpydon.workers.dev/get/windows/x64) · [Windows ZIP](https://cue.dumpydon.workers.dev/get/windows/x64/zip) · [GitHub release and SHA-256 checksums](https://github.com/dumpydon/cue/releases/tag/v0.4.18-windows-preview.1) · [Mac downloads](https://cue.dumpydon.workers.dev/install/#mac)

Cue uses the same Electron app, chat engine and local file formats on both platforms. Windows has its own installer, shortcuts, permissions and window controls. Some Mac integrations have no equivalent in this build.

## Install

1. Check **Settings → System → About → System type** for an x64-based processor. This preview targets Intel and AMD x64 PCs. There is no native Windows Arm64 or 32-bit package.
2. Download the setup EXE for a per-user installation and Start menu shortcut. To run from a folder, download the ZIP instead, select **Extract All**, then open **cue.exe**. Keep its supporting files together. GitHub's **Code → Download ZIP** contains source files.
3. The Windows preview is **unsigned**. Compare the download with the SHA-256 on the [installation page](https://cue.dumpydon.workers.dev/install/#windows) or in the release's `SHA256SUMS.txt`. Follow your device policy if Windows warns or blocks the file. Stop if the checksum differs.
4. In Cue, open **Settings → API Keys**, select a provider and model, and try a typed question. Voice is optional. For local transcription, choose **Audio → Local** and download or import a speech model. The runtime is included in both packages.
5. For updates, quit Cue first. Run the new installer or extract the new ZIP to a fresh folder. The app keeps chats and preferences separately. Treat that profile as private. Remove an installed copy in **Windows Settings → Apps**.

To check the installer in PowerShell from the download folder, run

```powershell
Get-FileHash -Algorithm SHA256 -Path .\cue-0.4.18-windows-x64-setup.exe
```

## Windows and Mac comparison

These are 50 checks for common tasks and platform differences. The list includes installation and reliability checks, so it does not represent a count of every Cue feature.

- **Package** means the Windows runner ran the distributed application from both the installed folder and the extracted ZIP.
- **App** means a Windows Electron interaction test exercised the shared app with a temporary profile. The tests use synthetic providers, clipboard data, screen frames, audio and shortcut registration where needed.
- **Device** means the code path exists and still needs a check on the intended PC, audio setup or live provider.
- **Different** means Windows uses a native alternative or omits a Mac-only feature.

| # | Area | Evidence | Windows behavior |
|---:|---|---|---|
| 1 | Install and remove | Package | The per-user installer and uninstaller run on a clean Windows profile. |
| 2 | ZIP distribution | Package | The extracted app launches. Its executable matches the installed copy byte for byte. |
| 3 | First launch | Package | Windows-specific permission guidance appears. Skipping onboarding persists. |
| 4 | Settings | Package | All five tabs are present. Attachment quality starts at Balanced. |
| 5 | Relaunch | Package | A change to Economy survives Quit and a second launch. |
| 6 | Local speech runtime | Package | The bundled x64 Whisper server starts and prints its model options. |
| 7 | Typed question | App | Enter and Send submit the draft and explicit attachments without a new screenshot. |
| 8 | Follow-up questions | App | Conversation context carries forward without reattaching the previous image. |
| 9 | Smart assist | App | Alt + Shift + Enter and the button request a screenshot for that turn. |
| 10 | Suggested reply | App | Shift + Enter uses conversation context and preserves the unsent draft. |
| 11 | Multiline text | App | Ctrl + Enter or Alt + Enter adds a line break. |
| 12 | Text composition | App | Confirming IME input does not submit the draft. |
| 13 | Fast and Smart models | App | The two model choices are independent and survive settings reloads. |
| 14 | Model discovery | App | The model picker handles a changing provider catalog and isolates provider choices. |
| 15 | Answer streaming | App | Partial text renders as it arrives. Stale output is discarded. |
| 16 | Stop and recovery | App | Stop preserves partial answers. The next question works after an interrupted request. |
| 17 | Formatted answers | App | Code highlighting, math, tables and line wrapping render locally. |
| 18 | Copy controls | App | Separate copy actions preserve code, plain text and Markdown. |
| 19 | Sent messages | App | Expand, copy, edit, cancel and resend preserve whitespace and the original draft. |
| 20 | Image import | App | Picked files keep their names. Pasted screenshots get a screenshot label. |
| 21 | Multiple attachments | App | A draft can hold multiple images. Removing one leaves the others in place. |
| 22 | Image inspection | App | Fit, actual size, copy and dismiss work from the chat and saved history. |
| 23 | Attachment quality | App | Changing quality re-encodes the draft and updates the size label. |
| 24 | PDF import | App | A generated PDF opens locally. Invalid page ranges are rejected. |
| 25 | File limits | App | Files larger than 15,000,000 bytes are rejected before submission. |
| 26 | Saved inputs | App | History restores the image and transcript excerpt used for an answer. |
| 27 | Chat library | App | Search, rename, pin, unpin, delete and restore work. |
| 28 | Draft isolation | App | Switching threads restores each draft without sending it. |
| 29 | Reading position | App | Scrolling, resuming across pages and jumping to the newest answer work. |
| 30 | Saved chats | App | A second process restores chat history and per-chat memory. |
| 31 | Recordings | App | Transcript paging, saved summaries and Trash restoration work. |
| 32 | Meeting modes | App | Create, edit, reorder and activate modes. Active context is used in the prompt. |
| 33 | Reference files | App | File import, drag and drop, and duplicate checks use the same mode editor. |
| 34 | Appearance | App | Six themes, keyboard selection, persistence and zoom controls are available. |
| 35 | Small windows | App | Compact chat and settings layouts keep controls reachable and longer panes scroll. |
| 36 | Tray and shortcuts | App | Hide, show, minimize, restore and shortcut registration follow the window state. |
| 37 | Audio controls | App | Microphone and call meters respond independently to simulated audio, silence and mute. |
| 38 | Meeting audio | App | Off by default. Enabling it allows output audio alongside the microphone. |
| 39 | Live transcript | App | Separate speakers, caption updates and transcript-based replies use simulated speech. |
| 40 | Error feedback | App | Offline and invalid-key notices can be dismissed. The timed notice fades without taking the draft. |
| 41 | Live AI requests | Device | Model access, images, limits, billing and cloud speech depend on the chosen provider and key. |
| 42 | Real calls | Device | Verify physical microphones, headsets, output routing, Bluetooth and actual speech recognition on the PC. |
| 43 | Desktop capture | Device | Check the selected monitor and scaling. Windows uses Electron desktop capture. |
| 44 | Screen sharing | Device | Results vary by capture tool and remote session. Assume the window can be seen. |
| 45 | Window focus | Different | Windows uses ordinary keyboard focus, taskbar and Alt + Tab behavior. Mac Uncanny Presence is unavailable. |
| 46 | File chooser | Different | The + button opens the Windows file picker. The Mac-specific picker is unavailable. |
| 47 | Image formats | Different | Windows uses the built-in browser decoder. Mac also has a native conversion fallback. Export unsupported files as PNG or JPEG. |
| 48 | Multiple desktops | Different | The Mac all-desktops switch is absent. Use Windows desktop controls. |
| 49 | App discovery | Different | The installer adds a Start menu entry. Spotlight registration applies only to macOS. |
| 50 | System permissions | Different | Use Windows microphone access for desktop apps. Mac Screen Recording settings and repair controls do not apply. |

## Evidence and remaining checks

The [preview workflow](../.github/workflows/windows-preview.yml) runs the [package checks](../scripts/check-windows-build.ps1), [launch checks](../scripts/smoke-windows-package.cjs) and Electron scenarios on GitHub-hosted Windows runners. [View Windows runs](https://github.com/dumpydon/cue/actions/workflows/windows-preview.yml). The [release manifest](https://cue.dumpydon.workers.dev/release.json) records a separate source revision, file size and SHA-256 for each platform's downloads.

Before relying on the preview for a live call, try a short local test with consent. Check a typed answer, an image on a non-sensitive test screen and a short speech sample. Verify the microphone alone first. Then opt in to meeting audio and check the Call meter. Other audio playing on that output can also be included. Hardware, Windows policies, conflicting global shortcuts, multi-monitor scaling and paid provider access can differ from the hosted test environment.

For a source build on Windows x64, install the [prerequisites](../README.md#run-from-source), then run `npm ci`, `npm test` and `npm run dist:win` from the repository root. The EXE and ZIP are written to `dist`.
