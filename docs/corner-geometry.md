# Cue corner geometry

Apple describes two related design decisions. Continuous rounded rectangles ease into the straight edge. Concentric layouts reduce the inner radius by the inset between two aligned edges. Cue applies these selectively to its floating window, reading surfaces and controls. The pixel values below are Cue design choices. [Continuous curvature](https://developer.apple.com/documentation/swiftui/roundedcornerstyle/continuous) · [WWDC25 design guidance](https://developer.apple.com/videos/play/wwdc2025/356/)

| Surface | Implementation |
| --- | --- |
| Floating chat window | The outer curve reaches 28 native display-independent pixels along each edge. In protected mode the inner surface subtracts the protection inset. A nine-slice vector mask keeps the corners the same shape as the window stretches. The dotted perimeter follows the same cubic construction. |
| Sidebar and chat composer | The filled library sidebar and composer use 16 CSS px radii. Sidebar tabs use a 10 px container and a 7 px selection inside 3 px of padding. |
| Chat messages and attachments | The Codex-theme user bubble uses a smooth corner reaching up to 22 px. Draft and history thumbnails use 10 px corners. The screenshot viewer uses a 22 px outer radius and an 11 px image-area radius, accounting for 10 px padding and a 1 px border. |
| Copy, quick actions and toolbar | Copy answer and New chat use 8 px corners. The primary and secondary quick actions use 10 px. The floating toolbar uses a capsule, with rounded rectangular icon buttons inside. |
| Appearance and model menus | Both menus use a 15 px outer radius. A theme row uses 8 px inside 6 px padding plus a 1 px border. A model row uses 9 px inside 5 px padding plus a 1 px border. |
| Website product previews | Code, transcription, provider and mode cards use a 24 px corner reach. Supporting mode controls and provider tiles use 9 px radii. Browsers with native corner shaping use a superellipse. Older WebKit and Chromium engines can draw the product cards with the same vector masks as Cue. |
| Website navigation and reading | Download and mobile navigation menus use 17 px outer radii. Their items use 10 px and 8 px respectively, accounting for each menu’s padding and border. Story cards, FAQ items and release cards use 18 px radii. |

The masks are static local assets. Only the existing resize observer updates the dotted outline. Compact controls use ordinary rounded rectangles on the packaged Electron runtime. True circles and capsules retain their geometric meaning for status dots, send buttons and the floating toolbar.
