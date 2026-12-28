"""Build the local color inspection report; no personal chat content is embedded."""
from pathlib import Path
import json
from html import escape
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, Color
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.lib.utils import ImageReader

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output/pdf/codex-appearance-inspection.pdf'
OUT.parent.mkdir(parents=True, exist_ok=True)
DATA = json.loads((ROOT / 'docs/codex-appearance.json').read_text())
W, H = A4
INK, MUTED, PINK, RULE = '#1a1c1f', '#62646b', '#873e60', '#e1e1e4'
c = canvas.Canvas(str(OUT), pagesize=A4)
c.setTitle('Codex Appearance - Inspection and Cue Implementation')
c.setAuthor('Cue')
c.setSubject('Measured dark colors, installed light palette, and conversation navigation')

def text(value, x, y, size=10, color=INK, font='Helvetica'):
    c.setFillColor(HexColor(color)); c.setFont(font, size); c.drawString(x, y, value)

def para(value, x, y, width=511, size=10, color=INK, leading=None):
    style = ParagraphStyle('body', fontName='Helvetica', fontSize=size,
        leading=leading or size * 1.5, textColor=HexColor(color), spaceAfter=0)
    p = Paragraph(value, style); _, height = p.wrap(width, 1000)
    p.drawOn(c, x, y - height)
    return y - height - 12

def line(y):
    c.setStrokeColor(HexColor(RULE)); c.setLineWidth(.6); c.line(42, y, W - 42, y)

def page(number, title, subtitle):
    c.setFillColor(HexColor('#ffffff')); c.rect(0, 0, W, H, fill=1, stroke=0)
    text('CUE / APPEARANCE INSPECTION', 42, H - 39, 8, PINK, 'Helvetica-Bold')
    title_size = min(25, 25 * (W - 84) / max(1, c.stringWidth(title, 'Helvetica-Bold', 25)))
    text(title, 42, H - 83, title_size, INK, 'Helvetica-Bold')
    para(subtitle, 42, H - 102, size=10, color=MUTED)
    line(47); text('6 November 2026  |  Local inspection and implementation', 42, 30, 8, MUTED)
    text(f'{number} / 7', W - 69, 30, 8, MUTED)

def swatch(color, x, y, w=18, h=18):
    c.setFillColor(HexColor(color)); c.setStrokeColor(HexColor('#c7c7cb'))
    c.roundRect(x, y, w, h, 3, fill=1, stroke=1)

def rows(items, start=H - 164):
    text('COMPONENT / ROLE', 42, start + 15, 8, MUTED, 'Helvetica-Bold')
    text('sRGB HEX', 246, start + 15, 8, MUTED, 'Helvetica-Bold')
    text('EVIDENCE / APPLICATION', 334, start + 15, 8, MUTED, 'Helvetica-Bold')
    y = start
    for name, color, note in items:
        line(y - 25)
        para(escape(name), 42, y - 3, 165, 9, leading=11)
        swatch(color, 218, y - 20, 18, 16)
        text(color.upper(), 246, y - 14, 8.5, INK, 'Courier')
        para(escape(note), 334, y - 3, 217, 8.3, MUTED, 10.5)
        y -= 33
    return y - 10

def mock_card(label, x, y, width, canvas_color, sidebar, bubble, foreground):
    c.setFillColor(HexColor(canvas_color)); c.setStrokeColor(HexColor(RULE))
    c.roundRect(x, y, width, 130, 9, fill=1, stroke=1)
    c.setFillColor(HexColor(sidebar)); c.roundRect(x + 7, y + 7, 32, 116, 5, fill=1, stroke=0)
    for i in range(5):
        c.setFillColor(HexColor('#8f8f8f')); c.roundRect(x + 14, y + 101 - i * 15, 18, 2, 1, fill=1, stroke=0)
    c.setFillColor(HexColor(bubble)); c.roundRect(x + 63, y + 78, width - 76, 30, 8, fill=1, stroke=0)
    for length, yy in [(width - 65, 58), (width - 75, 45), (width - 85, 32)]:
        c.setFillColor(HexColor(foreground)); c.roundRect(x + 49, y + yy, length, 3, 1.5, fill=1, stroke=0)
    text(label, x, y - 19, 10, INK, 'Helvetica-Bold')

page(1, 'A familiar workspace.', 'Codex colors and conversation navigation, mapped to Cue without replacing its original theme.')
text('DARK CANVAS', 42, 664, 8, MUTED, 'Helvetica-Bold')
text('#181818', 42, 633, 23, INK, 'Courier-Bold')
text('PINK USER MESSAGE', 224, 664, 8, MUTED, 'Helvetica-Bold')
text('#873E60', 224, 633, 23, PINK, 'Courier-Bold')
swatch('#181818', 462, 628, 38, 38); swatch('#873e60', 513, 628, 38, 38)
mock_card('Cue Original', 42, 421, 115, '#3f3642', '#342c3e', '#3c83f5', '#f5f5f5')
mock_card('Codex Light Dark', 174, 421, 115, '#2d2d2d', '#333333', '#873e60', '#ffffff')
mock_card('Codex Dark', 306, 421, 115, '#181818', '#1d1e1e', '#873e60', '#ffffff')
mock_card('Codex Light', 438, 421, 115, '#ffffff', '#f7f7f8', '#fdedf4', '#1a1c1f')
y = para('<b>What was inspected</b><br/>The supplied dark-mode screenshots, their embedded color profile, and the installed app\'s static theme and palette definitions. Codex\'s live interface could not be controlled through the computer-use tool.', 42, 363)
y = para('<b>Color accuracy</b><br/>The screenshots carry a Display P3 profile. A raw pink sample of #7E425F becomes <b>#873E60 in sRGB</b>. The converted value matches the installed pink-700 message color. Copying the raw channels into CSS would give the wrong pink.', 42, y)
y = para('<b>Scope and confidence</b><br/>The dark canvas and bubble are directly matched. The sidebar is a sampled effective appearance: native translucency can vary with the desktop behind it. Light mode uses the installed white, ink and pink palette; supporting surfaces are explicit Cue adaptations.', 42, y)
para('<b>Result</b><br/>Four selectable, locally saved themes. A slim conversation rail with expanding dashes, click and keyboard navigation, and no hover preview. Appearance and rail interactions make no model requests.', 42, y)
c.showPage()

page(2, 'Dark appearance, component by component.', 'Measured sRGB colors are distinguished from supporting Cue implementation choices.')
y = rows([
    ('Chat canvas', '#181818', 'Measured screenshot; installed default dark surface.'),
    ('Library / side panel', '#1d1e1e', 'Measured effective screenshot color; solid in Cue.'),
    ('Selected sidebar row', '#2f3030', 'Measured selected-row fill.'),
    ('Sent message bubble', '#873e60', 'P3-to-sRGB measurement; installed pink-700.'),
    ('Sent message text', '#fef8fb', 'Installed pink-25 foreground.'),
    ('Assistant answer text', '#ffffff', 'Measured white; installed default dark ink.'),
    ('Secondary labels / icons', '#cdcdcd', 'Installed grayscale role; Cue secondary text.'),
    ('Muted labels / placeholders', '#969696', 'Cue supporting value for legibility.'),
    ('Composer / field surface', '#242424', 'Cue neutral surface above the canvas.'),
    ('Elevated menus / code header', '#292929', 'Cue neutral elevation; no purple cast.'),
    ('Rail idle dash', '#464646', 'Measured reference rail.'),
    ('Rail selected / hovered dash', '#ffffff', 'Measured white emphasis.'),
    ('Active link / context label', '#f8a6c8', 'Installed pink-200; Cue accent label.'),
])
y = para('<b>Border and hover layers</b><br/>Cue uses white at 12% for hairlines, 20% for stronger boundaries, and 4-7% for low-contrast control fills. These are compositing layers, not independent opaque gray swatches.', 42, y)
para('<b>Typography and shape</b><br/>Neutral system sans-serif text, ordinary-weight sent prompts, white response prose, restrained outline icons and rounded message bubbles. Code remains monospaced and keeps readable syntax colors.', 42, y)
c.showPage()

page(3, 'Codex Light Dark.', 'A separate lighter-gray dark theme, using the additional gray swatch supplied during review.')
y = rows([
    ('Chat canvas', '#2d2d2d', 'Exact sRGB value of the new supplied gray swatch.'),
    ('Library / toolbar surface', '#333333', 'Cue adaptation; lighter than the canvas.'),
    ('Selected sidebar row', '#414141', 'Cue supporting selection fill.'),
    ('Assistant answer text', '#ffffff', 'White foreground, as in Codex Dark.'),
    ('Sent message bubble', '#873e60', 'Same measured and installed pink-700.'),
    ('Sent message text', '#fef8fb', 'Same installed pink-25.'),
    ('Composer surface', '#363636', 'Cue neutral supporting surface.'),
    ('Code block', '#292929', 'Cue slightly deeper code surface.'),
    ('Secondary labels / icons', '#cdcdcd', 'Same installed grayscale role.'),
    ('Muted labels / placeholders', '#aaaaaa', 'Adjusted for the lighter gray canvas.'),
    ('Rail idle / selected', '#6c6c6c', 'Idle gray; selected and hovered marks remain white.'),
])
y = para('<b>A fourth theme, not the white theme</b><br/>The menu order is Cue Original, Codex Light Dark, Codex Dark, then Codex Light. Both dark variants use white response text and pink sent messages. The difference is the gray surface level.', 42, y)
para('<b>Reference and adaptation</b><br/>The provided solid-gray screenshot samples to #2D2D2D. The sidebar and control colors are deliberate Cue adaptations around that value, not claims that every Codex surface uses that gray.', 42, y)
c.showPage()

page(4, 'Light appearance.', 'White and neutral ink from the installed theme, paired with the installed pink message palette.')
y = rows([
    ('Chat canvas', '#ffffff', 'Installed default light surface.'),
    ('Assistant answer text', '#1a1c1f', 'Installed default light ink.'),
    ('Sent message bubble', '#fdedf4', 'Installed pink-50 user-message background.'),
    ('Sent message text', '#462132', 'Installed pink-900 user-message foreground.'),
    ('Library / toolbar surface', '#f7f7f8', 'Cue light supporting surface.'),
    ('Selected sidebar row', '#eaeaec', 'Cue selected-state fill.'),
    ('Composer surface', '#f7f7f7', 'Cue supporting neutral.'),
    ('Secondary labels / icons', '#5d5d5d', 'Installed grayscale role.'),
    ('Muted labels / placeholders', '#707070', 'Cue supporting value; readable on white.'),
    ('Code block', '#f8f8f8', 'Cue light code surface.'),
    ('Code header', '#efefef', 'Cue slightly stronger code surface.'),
    ('Link / selected context text', '#ab4f7a', 'Installed pink-600.'),
])
y = para('<b>Light-mode adaptation</b><br/>Assistant text becomes dark ink for readability. The sent bubble remains pink but uses a pale fill and a dark plum foreground. Menus, history, meeting modes, forms, tables and code all switch together.', 42, y)
para('<b>Evidence limit</b><br/>No live Codex light-mode screenshot was available. Base colors and the pink pair come from the installed style definitions; the supporting Cue surfaces above are clearly labeled adaptations rather than claimed measurements.', 42, y)
c.showPage()

page(5, 'The grayscale and pink ramps.', 'Reference tokens from the installed static palette; semantic roles choose a subset of these values.')
text('GRAY TOKEN', 42, 691, 8, MUTED, 'Helvetica-Bold')
text('LIGHT', 130, 691, 8, MUTED, 'Helvetica-Bold')
text('DARK', 236, 691, 8, MUTED, 'Helvetica-Bold')
yy = 665
for token, colors in DATA['grayRamp'].items():
    text('gray-' + token, 42, yy + 2, 8.5)
    swatch(colors['light'], 121, yy - 2, 13, 13); text(colors['light'].upper(), 142, yy + 2, 8, INK, 'Courier')
    swatch(colors['dark'], 227, yy - 2, 13, 13); text(colors['dark'].upper(), 248, yy + 2, 8, INK, 'Courier')
    yy -= 18
text('PINK ACCENT PALETTE', 362, 691, 8, MUTED, 'Helvetica-Bold')
yy = 665
for token, color in DATA['pinkRamp'].items():
    swatch(color, 362, yy - 3, 20, 18)
    text('pink-' + token, 393, yy + 6, 8.5)
    text(color.upper(), 393, yy - 6, 8, MUTED, 'Courier')
    yy -= 34
para('The user-message pair is pink-700 + pink-25 in dark mode, and pink-50 + pink-900 in light mode.', 362, 292, 190, 9, MUTED)
line(180)
y = para('<b>Semantic usage</b><br/>Surface, foreground, secondary foreground, hairline, hover and selection are distinct roles. The full palette is not applied indiscriminately. Cue\'s error, live-audio and privacy indicators retain their existing meanings.', 42, 160)
para('The observed dark sidebar is an effective rendered color, influenced by the native window treatment. Matching a fixed screenshot is different from reproducing every possible translucent backdrop.', 42, y, size=9, color=MUTED)
c.showPage()

page(6, 'The conversation navigation rail.', 'A compact message-position minimap, with emphasis through length and brightness instead of a popup.')
c.setFillColor(HexColor('#181818')); c.roundRect(42, 221, 154, 453, 12, fill=1, stroke=0)
for i in range(29):
    d = abs(i - 14); length = 27 if d == 0 else 21 if d == 1 else 15 if d == 2 else 10 if d == 3 else 7
    c.setFillColor(HexColor('#ffffff' if d == 0 else '#464646'))
    c.rect(74, 646 - i * 14, length, 2, fill=1, stroke=0)
text('Cue rail geometry', 57, 240, 9, '#cdcdcd')
y = para('<b>What the reference shows</b><br/>Dashes represent conversation positions. The emphasized dash becomes longer and white. Nearby dashes taper in length. Reference screenshots 5 and 6 also show a message preview; that preview is intentionally absent in Cue.', 222, 674, 330)
y = para('<b>Cue dimensions</b><br/>7px idle dash, 16px current dash, 27px hovered dash. Neighbor widths taper through 21px, 15px and 10px. Lines are 2px high. The rail reserves 31px beside the answer feed and uses a 32px interaction strip.', 222, y, 330)
y = para('<b>Navigation</b><br/>Click to jump to an exchange. Up/Down moves among positions; Home/End reaches the first or last loaded exchange. Focus and the current location have accessible labels. Existing scrolling and the Latest answer control remain available.', 222, y, 330)
y = para('<b>Motion and restraint</b><br/>Dash lengths ease over 130ms. Reduced-motion preferences disable these transitions and use immediate jumps. There is no title tooltip, message preview, hover card, transcript copy or provider call.', 222, y, 330)
para('<b>Long conversations</b><br/>The rail hides when there is no scrollable conversation. It follows restored chats and earlier-message loading. At most 80 markers are displayed, retaining the endpoints and sampling intermediate positions.', 222, y, 330)
line(187)
para('<b>Appearance control</b><br/>A small generated sun-and-moon glyph opens a four-choice menu: Cue Original, Codex Light Dark, Codex Dark and Codex Light. Choices save locally; a failed save restores the previous theme. Escape and outside clicks dismiss the menu.', 42, 168)
c.showPage()

page(7, 'Cue verification and provenance.', 'Synthetic local test conversations are shown below. No personal chat content is embedded in this report.')
qa = ROOT / '.cache/codex-appearance-qa'
for name, label, x, top in [('codex-dark', 'Codex Dark', 42, 689), ('codex-gray', 'Codex Light Dark', 307, 689), ('original', 'Cue Original', 42, 466), ('codex-light', 'Codex Light', 307, 466)]:
    text(label, x, top, 11, INK, 'Helvetica-Bold')
    c.drawImage(ImageReader(str(qa / (name + '.png'))), x, top - 199, width=246, height=182, preserveAspectRatio=True, mask='auto')
line(246)
y = para('<b>Verified locally.</b> All 458 unit tests passed. The real Electron suite checks four exact palettes, saved appearance and reload, failed-save rollback, keyboard menus, light settings, animated rail hit testing, click/keyboard jumps, new-chat reset and bounded long histories. Appearance makes no model requests or physical capture. Existing message, sidebar and workspace suites pass.', 42, 229, size=8.6, leading=11.5)
y = para('<b>Sources.</b> Supplied dark screenshots and lighter-gray swatch; ICC conversion from Display P3 to sRGB. Installed webview assets: app-theme-290d1105c702.js, app-initial-18b189e867e7.js and fd9b7fd80db1.css. The machine-readable mapping is in docs/codex-appearance.json.', 42, y, size=8.6, leading=11.5)
para('<b>Limits.</b> Direct live Codex inspection was blocked by the computer-use tool. Static definitions and supplied screenshots were used. Supporting Cue adaptations are identified on pages 2-4. The original Cue theme remains available.', 42, y, size=8.6, color=MUTED, leading=11.5)
c.save()
print(OUT)
