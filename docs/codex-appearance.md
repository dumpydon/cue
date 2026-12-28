# Appearance themes and conversation navigation

Cue starts in Codex Light Dark. The sun-and-moon toolbar button opens the six
available themes, including Cue Original. New installations and missing or
invalid settings use the same default. A saved `appearanceTheme` takes priority.
The renderer caches the choice for first paint and restores the previous theme
if saving fails.

Codex Light Dark uses the newly supplied `#2d2d2d` gray for the chat canvas,
with a slightly lighter `#333333` library and white text. It appears directly
above Codex Dark in the menu.

Dark mode uses the measured `#181818` canvas and `#873e60` sent-message pink.
The supplied PNGs contain a Display P3 color profile: their raw pink channels
read `#7e425f`, but correct conversion to sRGB yields `#873e60`, matching the
installed Codex pink-700 palette. The sampled sidebar is `#1d1e1e`; its exact
native translucency can depend on the desktop behind Codex. Cue uses a solid
matching surface. Light mode uses the installed white surface, `#1a1c1f` ink,
`#fdedf4` bubble and `#462132` bubble text. Supporting light surfaces are Cue
adaptations. No live light-mode screenshot was available, and the computer-use
tool does not permit controlling Codex itself. The PDF distinguishes these
sources and includes the full reference gray ramp and pink accent ramp.

Themes cover the toolbar, chat, library, transcript/history views, settings,
meeting modes, menus, composer, prompts, answer prose, code, mathematics and
tables. Capture/privacy indicators retain their meanings. Appearance-only
settings saves do not clear transcription failure guards, emit model changes,
or restart slide polling. Appearance does not change prompts or token budgets.

The rail beside the answer feed represents loaded exchanges. Its current dash
is bright; hovering expands nearby dashes with a tapered shape. There are no
message previews or native title tooltips. Click, Up/Down and Home/End navigate
the loaded conversation. It observes layout changes, restores with saved chats,
hides for empty/non-scrollable feeds, respects reduced motion, and caps the
visible markers at 80 while keeping the endpoints. It makes no provider calls.

## Theme icon

The user selected the simple sun-and-moon design; Cue/OpenAI branding variants
are not used. The toolbar renders it at 20px with a 125% mask scale and crisp
0.3px outline expansion in each direction for stronger visual weight.

The final asset is `renderer/assets/theme-appearance.png`, generated with the
built-in `image_gen` tool. It is a clean sun-and-moon glyph, used as a luminance
mask so its black background does not appear in the toolbar. The earlier
combined Cue/code emblem was rejected and is not used.

Final generation prompt:

> Create a single professional APPEARANCE / LIGHT-DARK THEME toolbar glyph.
> Flat two-color vector-style design only: clean thin WHITE line art on a
> perfectly uniform solid BLACK (#000000) square background. Icon: a crescent
> moon at lower right and a small sun with five short rays at upper left, the
> conventional light/dark appearance symbol. Consistent thin rounded strokes,
> smooth mathematical curves, simple geometry, visually balanced, crisp at
> 18px. Center the unified icon with 15% clear margin. Pure white icon strokes
> and pure black background; no gray, no texture, no noise, no stippling, no
> grain, no shading, no glow, no gradients, no transparency, no shadows, no
> wordmark, no text, no branding, no watermark, no extra graphics. This image
> will be used as a luminance mask, so keep every area other than the smooth
> white glyph perfectly black.

## Verification and report

`scripts/smoke-appearance.cjs` uses the real renderer and IPC with synthetic chats
and a disposable profile. It checks exact colors, persistence/reload, save-error
rollback, keyboard controls, readable light settings, rail animation and hit
testing, bounded long history, and zero external/model requests. Existing
sent-message, chat-sidebar and workspace suites cover integration regressions.

`docs/codex-appearance.json` records the palette and evidence. Run
`scripts/build-appearance-report.py` with the bundled Python/ReportLab runtime
after the smoke suite to create `output/pdf/codex-appearance-inspection.pdf`.
The report uses only synthetic Cue screenshots and color facts; it embeds no
personal conversations. Render all seven pages with Poppler before delivery.
