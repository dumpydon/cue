# Cue

Cue is a floating desktop assistant for questions about your screen or a conversation.
In a design review, for example, you can ask what constraint the other person just raised, look at the code together, then turn the discussion into a list of decisions.
You choose what Cue can see and which AI provider to use.

**[Windows downloads](https://cue.dumpydon.workers.dev/install/#windows)** · **[Mac downloads](https://cue.dumpydon.workers.dev/install/#mac)** · [Try the interactive desktop demo](https://cue.dumpydon.workers.dev/#product-demo) · [Run from source](#run-from-source)

## Cue launch film · 38 seconds

<a href="https://cue.dumpydon.workers.dev/#film"><picture><source media="(prefers-reduced-motion: reduce)" srcset="site/public/media/cue-launch-poster.jpg"><img src="docs/media/cue-launch-full.webp" width="832" alt="Watch the Cue launch film: a laptop opens onto a call, Cue appears over a coding workspace, and an answer takes shape."></picture></a>

**[Watch in the player with sound](https://cue.dumpydon.workers.dev/#film)** · [Open the full MP4](https://cue.dumpydon.workers.dev/media/cue-launch.mp4?v=a1554812224b) · [English captions](site/public/media/cue-launch.vtt)

The animation above is the complete homepage film, without sound. It illustrates the product; it is not a recording of the current app.
The interactive demo above the film on the website lets you move Cue over a sample call and try the controls yourself.

## Install and start

### Windows x64

Choose the [Windows setup EXE](https://cue.dumpydon.workers.dev/get/windows/x64) for a Start menu shortcut or [download the Windows ZIP](https://cue.dumpydon.workers.dev/get/windows/x64/zip) and use **Extract All**. Keep the extracted folder together and open **cue.exe**. GitHub’s **Code → Download ZIP** gives you the source code.

This is an **unsigned developer preview** for Intel and AMD x64 PCs. There is no native Arm64 or 32-bit build. Check the [release files and SHA-256 sums](https://github.com/dumpydon/cue/releases/tag/v0.4.18-windows-preview.1) and follow your device’s security policy. Windows may warn about an unknown publisher. [Windows setup and feature comparison](docs/windows.md).

### macOS

**Mac download.** Choose the Apple silicon or Intel ZIP in the [installation guide](https://cue.dumpydon.workers.dev/install/), unzip it, and move **cue.app** to **Applications**.
The guide lists the checksum for each archive. [Read the 0.4.18 release notes](docs/checkpoints/0.4.18.md).
The [v0.4.18 developer preview](https://github.com/dumpydon/cue/releases/tag/v0.4.18-preview.1) uses a local development certificate. Apple hasn’t signed or notarized this preview.
Follow the installation guide if macOS blocks the first launch. Do not disable system security protections.

To update, quit Cue, replace the installed app, and reopen it.
Keep a single copy in Applications so that macOS permissions apply to the copy you actually use.
Your settings and saved meetings are kept separately from the app bundle.
The [release manifest](https://cue.dumpydon.workers.dev/release.json) identifies the source revision for the download.

### Linux

[Run Cue from source](#run-from-source).

### First session
If you use a local speech model, the app and the model are separate downloads.

1. **Connect your chat provider.** Open **Settings → API Keys**, enter your provider credentials, and choose a model. Type a question first to verify the connection before adding audio or screen capture. No Cue account is required. API usage is billed by your provider; a consumer chat subscription does not necessarily include API credit.
2. **Choose whether to transcribe.** Under **Settings → Audio**, select a cloud speech provider or **Local** to use whisper.cpp. For local speech, download or import a model from the same tab. A smaller model is a useful first test. Your chat provider and speech provider can be different.
3. **Allow only the inputs you need.** Typed chat works without capture permissions. For voice, allow desktop apps to use the microphone on Windows or grant Microphone access on Mac. To include sound from other apps, enable **Settings → Audio → Meeting audio**. Mac users also need Screen Recording access for screenshots and macOS 14.4 or later for meeting audio.
4. **Try a short session.** Select **Start session**, speak a sentence, and check **Transcription history**. The **You** meter tracks your microphone; **Call** tracks system audio, which appears as **Them** in the transcript. Select **End session** to stop new capture and let the last buffered words finish.

## Use Cue

| If you want to… | In the floating panel |
| --- | --- |
| Recall a constraint or draft a response | Choose **What should I say?** to use the recent conversation. |
| Ask about something visible | Choose **Smart assist** to take a fresh screenshot. You can include a question. |
| Ask about a file | Use **+** or paste an image, review the preview, then press **Enter**. |
| Ask a follow-up | Press **Enter** to send your question and any files you attached. Cue leaves the screen out. |
| Pull decisions out of a discussion | Choose **Recap**. Saved meetings are available under **History → Recordings**. |
| Revisit a technical answer | Open **History → Chats**, continue the thread, or copy a code block or the full answer as Markdown. |

For example, after a project review, ask “Which rollout decisions did we make, and who owned each one?” Check names and commitments against the transcript before sharing.
Cue can draft a reply; a draft is not a record of something you actually said.

<details>
<summary>See the chat workspace</summary>

![The neutral dark Cue chat workspace showing a sample discussion about running a beta with five teams.](docs/media/workspace-preview.webp)

Both desktop previews include the updated workspace. Use the sun and moon button to switch between six themes or change text size. [More workspace views](docs/media/README.md).

</details>

### Attach an image or PDF

Choose files up to **15 MB each**. Open an image preview to inspect it, or use **×** to remove it. For a long PDF, enter a page range such as `2–4`. Cue extracts text locally and renders scanned or illustrated pages as images. A selection can include up to 40 pages per PDF, subject to a combined limit of six attached images and 96,000 characters per message.

**Settings → Attachments** controls the image quality for screenshots, uploads, and rendered pages. **Balanced** is the default. Choose **Economy** for smaller images or **High detail** for fine print. The displayed sizes describe file data. Provider cost depends on the model and the input and output it processes.

### Use the overlay on Windows

Click the text box to type. The **+** button opens the Windows file picker. Use **Alt + Tab** or the taskbar to switch back to Cue. Standard Windows focus applies. Mac-specific controls for Uncanny Presence, Spotlight, and all-desktops mode are unavailable.

### Work with other Mac apps

The ghost button beside the desktop pin toggles **Uncanny Presence**. It starts on and remembers your choice. To type, click a field, choose **Type in Cue**, and wait for the outline. Escape leaves the composer with its draft intact. For one-click typing and the standard Mac file picker, turn the ghost button off.

To copy selected text while another app has the keyboard, right-click the selection and choose **Copy**. For keyboard navigation or multiple files in the picker, choose **Use macOS dialog**. Native dialogs can take focus.

### Shape the context

**Modes** give a conversation a purpose. For a planning call, attach a short project brief and note which trade-offs matter.
Choose **Set Active** before the call: editing a mode does not activate it. Modes accept text from PDF, DOCX, TXT, and Markdown files.
Scanned PDFs need a text layer; limits and truncation are shown in the app. Your originals stay unchanged.

**Fast** and **Smart** use the chat models you select in Settings.
Use Fast for a short reply and Smart when you want a more capable model to analyze the question.
If a response misses a requirement, stay in the same thread and name what was missing.
For a different project, start a new thread rather than bringing unrelated context along.

**History** keeps chats and recordings separate. A chat can remember preferences you set for that thread; you can edit or remove them.
A saved recording preserves transcript turns, and its summary can identify decisions, action items, and follow-up questions.
Those notes are generated by your selected chat provider, even when the initial speech transcription was local. [How Cue selects context](docs/response-generation.md).

### Useful shortcuts

These are the defaults for the downloadable preview. The toolbar offers the same main actions.

| Action | macOS | Windows |
| --- | --- | --- |
| Send the question and attached files | `Enter` | `Enter` |
| Smart assist with a screenshot | `Option Shift Enter` | `Alt Shift Enter` |
| What should I say? (in Cue) | `Shift Enter` | `Shift Enter` |
| Insert a line break | `⌘ Enter` or `Option Enter` | `Ctrl Enter` or `Alt Enter` |
| Show or expand Cue | `⌘ Shift /` | `Ctrl Shift /` |
| Open Settings | `⌘ ,` | `Ctrl ,` |

Drag the panel by its background and resize it from an edge. **Hide** collapses it to its toolbar.
Change opacity in **Settings → Appearance**. Change text size with `⌘−` or `⌘+` on macOS, or `Ctrl−` or `Ctrl+` on Windows.

When a reply is still generating, **Stop** keeps the partial answer and any follow-up you have typed.
Use the markers beside the conversation to jump between answers. Cue remembers your place in up to 64 chats until you quit. **Latest answer** returns to the active response.
Use **Copy Markdown** if you need the original formatting, or **Copy code** for just one code block.

## Privacy and providers

Cue stores settings, keys, threads, and recordings locally. History can also include the compressed images and transcript excerpts used to answer a question.
It has no required account or app telemetry, but **local history does not mean every request stays on the device**.
Treat the app’s data and any backups as private; its storage is not an encrypted vault.

| Action | Where the data goes |
| --- | --- |
| Ask a question | Your question and relevant context go to your selected chat provider. This can include attachments, extracted PDF text, and a screenshot when requested. |
| Use cloud transcription | Audio goes to the speech provider you selected in **Settings → Audio**. |
| Use local transcription | whisper.cpp transcribes on your computer. It does not silently fall back to cloud speech. Chat and meeting summaries may still use a cloud model. |
| Use a custom server | Requests and any credentials go to the base URL you configure. Verify the destination before entering a key. |

For chat, the public preview supports providers including OpenAI, Anthropic, Google Gemini, and compatible custom endpoints.
For speech, choose a supported transcription provider such as Deepgram or use local whisper.cpp.
These are independent choices: using one provider for chat does not give another provider your credentials.
Choose a provider and model that support the kind of input you intend to send.

Use Cue only where assistance and capture are permitted. Get consent before transcribing others.
Window exclusion from screen sharing is **best effort, not a guarantee**; capture tools can still show the panel. [Privacy details](https://cue.dumpydon.workers.dev/privacy/).

## Run from source

Install [Node.js](https://nodejs.org/) **22.12 or later**. From a terminal:

```bash
git clone https://github.com/dumpydon/cue.git
cd cue
npm ci
npm start
```

Cue is an Electron app written in JavaScript. Normal startup does not require compiling the optional speech runtime.
To test changes, run `npm test`; to build an unpacked app for your platform, run `npm run pack`.
For a distributable build, use `npm run dist:mac`, `npm run dist:win`, or `npm run dist:linux` on the appropriate platform.

If you want **local transcription in a source build**, run `npm run prepare:whisper` and then `npm run verify:whisper-runtime`.
On Mac, preparing the runtime needs CMake and the Xcode command-line tools.
The packaged Windows and Mac previews include the runtime. Add a speech model in **Settings → Audio**.

### Troubleshooting

| Symptom | First check |
| --- | --- |
| Audio meters move, but no text appears | The meters measure sound, not recognition. Check the transcription status, selected speech provider, credentials, or local model. [Audio indicators](docs/audio-activity.md) |
| Only your voice appears | Confirm that the meeting app is producing audio. Check **Meeting audio** and the PC’s default output device. On Mac also check Screen Recording permission and macOS 14.4+. [Mac capture permissions](docs/macos-capture-permissions.md) |
| Chat works, but another action fails | Check the API key, model, and credit for that action. A key that supports text chat may not support images or speech. |
| Source startup fails with a `getPath` error | If the shell sets `ELECTRON_RUN_AS_NODE`, clear it and restart: `unset ELECTRON_RUN_AS_NODE` in a Mac/Linux shell or `Remove-Item Env:\ELECTRON_RUN_AS_NODE` in PowerShell. |

To check macOS keyboard behavior on an idle, unlocked Mac, run `node_modules/.bin/electron scripts/smoke-macos-focus.cjs`. It builds a temporary app with Command Line Tools and sends test clicks and keystrokes. It requires permission to post events.

For a reproducible bug, [open an issue](https://github.com/dumpydon/cue/issues) with the platform, Cue version, and steps.
Do not include real meeting transcripts, screenshots with personal information, or provider keys.

[Answer reliability and recovery](docs/answer-reliability.md) · [Website development](site/README.md) · [License: GPL-3.0-or-later](LICENSE)
