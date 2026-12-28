# Responsive conversation layout

## Findings

The original feed applied a 70ch limit to individual prose children while the
exchange container and composer filled the pane. Sent bubbles used 75% of that
unbounded exchange width. On a wide window, this put a short answer column at
the far left and very wide pink bubbles at the far right. Prompt text was 15px
while ordinary answer text was 20px. The composer also reserved 22px below
itself even when its speech-ready indicator was absent.

The installed Cue window measured 80% zoom during inspection. Zoom and screenshot
rescaling make direct pixel comparisons between Cue and Codex unreliable. The
layout now uses the actual available pane rather than guessing that percentage
or basing breakpoints on Electron's full viewport, which includes transparent
300-DIP gutters on both sides.

## Layout policy

- Exchanges, composer, title strip and actions use the same centered reading
  track, capped at 50rem (800 CSS pixels with the normal root font). Large side
  margins appear only after the available chat pane exceeds that measure.
- Compact panes use their available track width. Long user prompts can fill
  that track; in wider panes bubbles cap at 88% / 44rem. The theme colors remain
  selectable, while the pink fill no longer spans an unrelated full canvas.
- Ordinary sent prompts and answers use 18px text. Explicitly smaller answer
  variants remain 16px. Prose, lists and headings use the track width rather
  than independently stopping at 70ch. Literal prompt whitespace remains intact.
- The status/meter header participates in layout instead of sitting absolutely
  over the conversation. Extra frame padding is small and stays in native DIP
  as text zoom changes.
- The rail reserves matching gutters on both sides of the track and retains
  its small native size under zoom. The latest-answer button is a small neutral
  down-arrow, independently sized from the prose.
- Width and height container queries progressively condense shortcuts, action
  labels and the composer in short panes. The input, send control, transcript
  control and answer feed remain usable. At extreme sizes, secondary chat
  metadata folds away; no stored messages or draft text are removed.
- Code and wide tables scroll within their own containers. Ordinary prose and
  unbroken identifiers reflow without causing a horizontal page scrollbar.

## Zoom

The Appearance menu displays the real current zoom. Cmd/Ctrl +/- and 0 continue
to control it, with supported levels from 67% through 200%. A main-process-owned
`windowZoomFactor` preference preserves it across reload and relaunch; a stale
renderer settings snapshot cannot overwrite that field. Zoom does not resize
the native window or change prompts, providers, capture state or API budgets.

When the viewport is short, native-sized toolbar/status controls stop consuming
extra vertical space as the conversation text grows. Popup geometry remains in
the correct viewport coordinates and is checked at 200% in the minimum window.

## Research references

- [MDN: CSS container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries)
  explains sizing components against their containing pane rather than the
  outer viewport.
- [MDN: CSS length values](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/length)
  distinguishes font-relative measures and container units. A `ch` is the
  advance width of the zero glyph, not a literal count of prose characters.
- [W3C: Understanding visual presentation](https://www.w3.org/WAI/WCAG22/Understanding/visual-presentation.html)
  discusses limited line length, spacing and resizing text to 200%. These guide
  the reflow tests; this document does not claim complete accessibility conformance.
- The inspected installed Codex CSS contains 40/42/48rem thread measures and an
  800px chat measure. Cue implements its own shared reading track and responsive
  controls rather than copying private conversation content.

## Verification

`scripts/smoke-responsive-chat.cjs` runs the real renderer, native geometry and
zoom controller in a disposable profile. Fifteen native size/zoom combinations
cover 520x360 through wide layouts at 75%, 80%, 90%, 100%, 125%, 150% and 200%.
It checks shared column centers/widths, header and composer bounds, available
answer space, core hit targets, the compact theme popup, native rail size, code
scrolling, inline/drawer library behavior, long draft preservation, and saved
visible zoom after reload. It forbids provider calls and physical capture.

Existing sent-message, sidebar, appearance, window and audio interaction suites
cover integration behavior. Synthetic preview images and measurements are kept
under `.cache/responsive-chat-qa/`; personal conversations are not embedded.
