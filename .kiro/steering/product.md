# Product steering — ReCeefax

## What it is

ReCeefax is a 1970s-style teletext service rebuilt as a
Progressive Web App. It delivers AI-curated news, weather,
sport, and campus notices to users with limited or no
internet access.

## Primary audiences

- Students at low-connectivity campuses
- Elderly users who find modern web UIs overwhelming
- Anyone who values low-data, plain-language information

## Product principles

1. **Offline first.** The service must work with zero
   connectivity after the first load. Never show a spinner
   where cached content exists.

2. **Plain language always.** Every line is rewritten to
   Grade 8 reading level or below. No jargon, no
   abbreviations without expansion, no passive voice.

3. **Fixed canvas.** 40 columns × 25 rows. Content must
   fit the frame. Nothing scrolls horizontally. Nothing
   overflows.

4. **Free to use.** No login, no account, no paywall.
   No ads. No tracking.

5. **Authentic aesthetic.** The mosaic palette and
   monospace grid are the product identity, not decoration.
   Do not modernise the look for its own sake.

6. **Fast everywhere.** Initial JS payload under 30 KB
   gzipped. No web fonts. No external CDN dependencies.

## What ReCeefax is not

- Not a news aggregator with infinite scroll
- Not a social platform
- Not a data-collection service
- Not a replacement for a full browser

## Content channels

| Number range | Channel |
|-------------|---------|
| 100–199 | Index and help |
| 200–299 | National news |
| 300–399 | Sport and weather |
| 400–499 | Campus / community |
| 500–599 | Entertainment |
| 600–799 | Reserved for future packs |
