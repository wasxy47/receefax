---
name: "teletext"
displayName: "Teletext"
description: "Write and check 1970s-style teletext pages: 40-column grid, 38-character lines, mosaic colours and plain language."
keywords: ["teletext", "ceefax", "receefax", "page json", "mosaic", "40 column", "38 character"]
---

# Teletext power

Use this power whenever you write, edit or review a teletext page.
In ReCeefax a page is a JSON file in `site/data/pages/{NNN}.json`.
The full style guide is `.kiro/steering/teletext-style.md`. If this
file and the style guide ever disagree, the style guide wins.

## 1. The grid

- 40 columns wide. Every row string is exactly 40 characters.
- 24 rows of page content, under a header row:
  - Row 0 is the header. The renderer rebuilds it from `page` and
    `title`, and adds a live clock. Keep a 40-char fallback text.
  - Row 1 is a blank spacer.
  - Rows 2 to 22 hold content.
  - Row 23 is a blank spacer.
  - Row 24 is the footer: `◄ PNNN         P100         PNNN ►`
- So a page JSON file always has 25 entries in `rows`: row 0 plus
  the 24 rows below it. The frame never scrolls.

## 2. The 38-character line rule

- Column 0 and column 39 are blank border padding.
- Columns 1 to 38 hold content: **38 printable characters at most.**
- This is a hard limit. Count every character, including spaces
  and block graphics.
- Never cut a word. Wrap at a word boundary and continue on the
  next row. Leave a trailing space where a sentence carries on, so
  the auditor can tell the line ended cleanly.
- Build a row like this: `" " + content.padEnd(38) + " "`.

Right: `COUNCIL REPAIRS BRIDGE ON HIGH ST` (33)
Wrong: `THE COUNCIL WILL REPAIR THE BRIDGE ON HIGH STREET` (49)

## 3. Colours

Each row has `fg` and `bg` fields holding a colour name. Use the 7
teletext colours plus black, and nothing else:

| Name    | Use it for                               |
|---------|------------------------------------------|
| white   | body text, rule lines                    |
| yellow  | headlines, highlights, header clock      |
| cyan    | page numbers, links, dividers, footer    |
| green   | sport art, good news                     |
| magenta | campus art, sample-content labels        |
| red     | warnings and errors, on black            |
| blue    | backgrounds and borders only             |
| black   | the page background, blank rows          |

- Never use hex codes, RGB, HSL, ANSI codes or HTML colour attributes.
- Never use blue for text. It fails contrast on black.
- Only blank rows may use black text on a black background.
- Optional `"bold": true` on headline rows. No italics, no underline.

## 4. Mosaic block characters

Use these for art, borders and dividers. They count toward the
38-character limit.

```
─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼   box drawing
█ ▓ ▒ ░                 block shading
▲ ▼ ◄ ►                 arrows
```

- Divider row: `─── LABEL ` then `─` up to 37 characters.
- Section art headers for P200, P300 and P302 live in
  `src/headers.js`, because the ingest scripts rebuild those pages.
  Change the art there, not in the JSON.
- Read-aloud strips box drawing and block shading, so art is never
  spoken. Arrows are kept.
- No emoji. No characters outside basic Latin and the list above.

## 5. Plain language

- Grade 8 reading level or below. Short sentences, common words.
- Active voice, subject first.
- No jargon. No abbreviations except well-known ones such as BBC,
  NHS and UK.
- Numbers as digits: 3, not three.
- Dates as `WED 23 JUL`. Times in 24 hours: `14:30`.
- Temperatures in Celsius.
- No em dashes, smart quotes or ellipsis character. Write `--`,
  `"` and `...` instead.
- Keep every number, date, score and name from the source text.

## 6. Pages and links

- Page numbers are unique, 100 to 799.
  100s index and help, 200s news, 300s sport and weather,
  400s campus, 500s entertainment.
- Every `PNNN` in any row must point to a page file that exists.
- A new page must also be added to `PAGE_LIST` in
  `site/js/router.js` and `PAGE_ASSETS` in `site/sw.js`, so it
  works offline.
- Each page JSON stays under 10 KB.

## 7. Check your work

Run both before you finish. Both must pass.

```
npm run audit:pages   # line length, cut-off words, colours, refs, size
npm test              # property-based and unit tests (Vitest)
```

- The audit also runs automatically when a page file is saved
  (hook: `.kiro/hooks/audit-on-page-save.json`).
- The `receefax` MCP server offers the same audit as the
  `audit_pages` tool.
- To regenerate live pages: `npm run ingest:all`, then
  `npm run edit:news` for the AI rewrite of P201 to P206.

## Page JSON template

```json
{
  "page": 402,
  "title": "EXAM TIMETABLE",
  "updated": "2026-11-30T12:00:00Z",
  "rows": [
    { "text": " P402     EXAM TIMETABLE    00:00:00    ", "fg": "white", "bg": "blue" },
    { "text": "                                        ", "fg": "black", "bg": "black" },
    { "text": " ─── EXAM WEEK ──────────────────────── ", "fg": "cyan",  "bg": "black" },
    { "text": " MON 7 DEC  09:30  Maths      Hall A    ", "fg": "white", "bg": "black" },
    "... rows 4 to 23 ...",
    { "text": " ◄ P401         P100         P403 ►     ", "fg": "cyan",  "bg": "black" }
  ]
}
```
