# Teletext style guide — ReCeefax

This guide governs all visual and content decisions.
Read it before writing any HTML, CSS, or page JSON.

---

## The frame

Every page is a fixed grid: 40 columns, 25 rows.
Row 0 is the header. Rows 1–24 are content.
Nothing outside the frame is interactive content.
The frame does not scroll.

---

## The 38-character line rule

Printable characters per line: maximum 38.
Columns 0 and 39 are reserved for border padding.
This is an absolute hard limit, not a guideline.

Count characters before writing a line.
Split long phrases across two lines.
Prefer shorter words when two words mean the same thing.

Right examples (≤38 chars):
  RAIN EXPECTED THURSDAY AFTERNOON
  COUNCIL REPAIRS BRIDGE ON HIGH ST
  TEMP: 14C  WIND: SW 20 MPH

Wrong examples (>38 chars):
  HEAVY RAINFALL IS EXPECTED ON THURSDAY AFTERNOON
  THE COUNCIL WILL REPAIR THE BRIDGE ON HIGH STREET

---

## Mosaic palette

Use only these eight colour names:

  black   white   red     green
  yellow  blue    magenta cyan

Never use hex codes, RGB, HSL, or any other form.
Never use blue for body text (contrast fails on black).
Use blue only for backgrounds or decorative borders.

Standard assignments:
  Header background  : blue
  Header text        : white or yellow
  Page number        : cyan
  Body text          : white
  Highlight / alert  : yellow or cyan
  Error / warning    : red on black
  Weather sun        : yellow
  Sport score        : cyan
  Border / rule line : white or cyan

---

## Typography

Font: system monospace stack.
  font-family: "Courier New", Courier, monospace;

No web fonts. No icon fonts.
All text is uppercase in headers.
Body text may be mixed case.
No italics. No underline (reserved for links on p101).

Font size scales to fill the viewport so the frame
always occupies the full screen height.
Use `vh` units on the frame, `ch` or `em` on the cell.

---

## Header (row 0)

Format:
  [PAGE NNN]  [SERVICE NAME]  [HH:MM:SS]

Left: current page number in cyan on blue.
Centre: service or section name in white on blue.
Right: live clock in yellow on blue.

Exactly 40 characters wide.
Example:
  P302        WEATHER         14:03:21

---

## Colour attribute syntax (page JSON)

Each row has `fg` and `bg` fields (colour name strings)
and an optional `bold` boolean.

Do not encode ANSI escape codes.
Do not use HTML colour attributes.
The renderer maps colour names to CSS custom properties.

---

## Content writing rules

1. Grade 8 reading level or below (Flesch-Kincaid).
2. Active voice. Subject first.
3. No abbreviations unless universally known (BBC, NHS, UK).
4. Numbers as digits (3, not three).
5. Dates: WED 23 JUL, not Wednesday 23rd July.
6. Times: 24-hour (14:30), not 2:30pm.
7. Temperatures: Celsius only.
8. No em dashes, no smart quotes, no ellipsis character.
   Use -- for a dash, " for quotes, ... for ellipsis.
9. No emoji. No Unicode beyond basic Latin and block chars.

---

## Block graphics

Use Unicode block elements for decorative borders and
dividers. Permitted characters:

  ─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼   (box drawing)
  █ ▓ ▒ ░                   (block shading)
  ▲ ▼ ◄ ►                   (arrows)

These count toward the 38-character line limit.

---

## Page structure template

Row 0:  Header (page number, title, clock)
Row 1:  Empty (black on black, acts as spacer)
Rows 2–22: Content rows
Row 23: Empty (spacer)
Row 24: Footer (prev page hint, index hint, next page hint)

Footer format:
  ◄ NNN   P100 INDEX   NNN ►

---

## Scanline effect

A subtle CSS repeating-linear-gradient overlay creates
the CRT scanline illusion. It must not reduce text
readability. Use `pointer-events: none` on the overlay.
Respect `prefers-reduced-motion`: remove the overlay
(not just the animation) when reduced motion is set.

---

## What not to do

- Do not add rounded corners to anything.
- Do not use box shadows.
- Do not use gradients on content areas.
- Do not use semi-transparent colours.
- Do not centre content inside a narrow column.
  The frame IS the page. Fill it.
- Do not add padding inside cells beyond the reserved
  border columns.
- Do not introduce a sidebar, navbar, or modal.
  Navigation is via the keypad and prev/next only.
