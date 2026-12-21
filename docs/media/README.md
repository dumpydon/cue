# README media

## Homepage launch film

[`cue-launch-full.webp`](cue-launch-full.webp) is the complete 38-second film in the project README: an 832 × 468, silent animation of the [homepage MP4](../../site/public/media/cue-launch.mp4), sampled at eight frames per second. It shows a product illustration, not a recording of the current desktop build. The [website player](https://cue.dumpydon.workers.dev/#film) has the original soundtrack, controls and [English captions](../../site/public/media/cue-launch.vtt). The [interactive desktop demo](https://cue.dumpydon.workers.dev/#product-demo) is a separate feature. No source video, audio or captions were modified.

## Development workspace previews

These are captures of the Cue desktop app’s development renderer on macOS, made on 21 December 2026. They show the interface in development, not the signed contents of the downloadable v0.4.17 preview. The public release and website have not changed as part of this documentation update.

| Asset | View | Sample content |
| --- | --- | --- |
| [workspace-preview.webp](workspace-preview.webp) | Neutral dark workspace and chat library | Whether to start a beta with five teams |
| [transcript-preview.webp](transcript-preview.webp) | Live transcription and separate audio meters | Two fictional speakers plan a pilot and feedback review |
| [code-preview.webp](code-preview.webp) | Light workspace with a formatted answer | Keeping the first occurrence of each JavaScript tag |

The window was rendered with an isolated profile and captured directly from Electron. Chats and replies were seeded locally. For the audio view, generated tones drove the input meters and a test transcription adapter supplied the two sample lines. No desktop, microphone, private chats, provider keys or model calls were used. A flat neutral margin was added around each window; the interface itself was not recolored. The static WebP files are lossless and contain no animation.

## Archived launch visuals

These older screenshots and GIF excerpts are retained for historical reference. They are no longer the screenshots shown in the project README.

- `cue-launch-preview.gif`: launch film, 5–26 seconds (21 seconds); opening Cue, incognito, Smart assist, window movement, and conversation context.
- `cue-conversation-preview.gif`: launch film, 22–30.5 seconds; conversation context and a coding answer.
- `cue-live-audio.png`: unchanged screenshot from `scripts/smoke-audio-context.cjs`,
  saved during the 0.4.15 release checks using synthetic microphone and loopback inputs.
- `cue-code-answer.png`: unchanged screenshot from `scripts/smoke-answer-format.cjs`,
  saved during the same release checks using a sample coding response.

The film and its illustrated interfaces are documented in
[`site/film-src/README.md`](../../site/film-src/README.md). Its original MP4,
soundtrack, captions, and poster remain unchanged. GIFs are silent, loop, and
respect GitHub's visitor-controlled animation preferences. The main README shows the complete WebP above instead of embedding these shorter historical GIFs.

Recreate either GIF with FFmpeg; adjust `-ss` and `-t` to the range above:

```sh
ffmpeg -ss 5 -t 21 -i site/public/media/cue-launch.mp4 \
  -filter_complex 'fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle' \
  -loop 0 docs/media/cue-launch-preview.gif
```
