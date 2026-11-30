# Frontend rules steering — ReCeefax

General frontend rules for any user-facing work in this project.
The rules below are copied from `FRONTEND_DESIGN_RULES.md`.

## Precedence

**The teletext style guide (`teletext-style.md`) wins on any conflict.**
If a rule in this file disagrees with the style guide, follow the
style guide and ignore the rule here. The hard constraints in
`tech.md` and `product.md` also take precedence over this file.

Known conflicts, all resolved in favour of the teletext rules:

- Typography: use only the system monospace stack. No web fonts,
  no font pairing, no type scale beyond the fixed grid.
- Art direction: the teletext look is fixed product identity.
  Do not pick a fresh visual direction or modernise it.
- Colour: only the 8 mosaic palette names. No hex values in page
  JSON, no gradients on content, no semi-transparent colours.
- Layout: the 40 x 25 frame is the page. No cards, sidebars,
  navbars, modals, rounded corners or box shadows.
- Responsive design: the frame scales as one unit to fit the
  viewport. It never reflows, and nothing scrolls.
- Icons and imagery: block graphics only. No icon fonts, emoji
  or images inside the frame.

Rules that still apply in full: accessibility, keyboard access,
visible focus states, reduced motion, working controls, loading
and error states, and the visual review before finishing.

---
# Frontend Design Rules — Distinctive, Production-Quality UI

Use these rules whenever you create, redesign, or modify a user-facing website or application. Your job is not merely to make the frontend functional. Deliver a coherent, polished interface with deliberate visual direction, excellent typography, spacing, responsive behavior, accessibility, and interaction details.

## 1. Core objective

Build interfaces that look intentionally designed for this specific product and audience — not like a generic AI-generated template.

- Understand the product, audience, primary user task, and context before choosing the visual direction.
- Make the visual language fit the product. A finance dashboard, developer tool, fashion store, portfolio, healthcare portal, and editorial site should not all look alike.
- Prioritize clarity, usability, hierarchy, consistency, and visual craft over decoration.
- A beautiful interface that is confusing or unusable is a failure. A functional interface that looks generic and unfinished is also a failure.
- Do not add visual complexity just to appear sophisticated.

## 2. First inspect, then design

Before changing code:

1. Inspect the existing project structure, framework, dependencies, routes, components, assets, and current styling.
2. Identify whether this is a new product, an existing product, a marketing website, or an application interface.
3. Preserve working functionality, existing product identity, and established design conventions unless the task explicitly requests a redesign.
4. Identify the main user journey and the most important action on each page.
5. Check available assets before creating replacements. Use relevant real product imagery, illustrations, logos, and icons where available.
6. Do not rewrite the stack or replace libraries without a real reason.

Do not blindly start coding before deciding what the interface should feel like.

## 3. Choose a fresh art direction for each project

For every new project, make a short internal design brief before implementation:

- **Product character:** What is the product and who is it for?
- **Visual thesis:** One sentence describing the intended mood, visual language, and personality.
- **Layout concept:** The overall composition and page structure.
- **Typography:** A suitable heading and body font pairing.
- **Color system:** A restrained palette with clear semantic roles.
- **Interaction character:** How hover, focus, menus, transitions, and feedback should feel.

Choose a direction that fits the product. Possible directions include (but are not limited to):

- Editorial / magazine
- Swiss / international typographic
- Minimal product / quiet luxury
- Neo-brutalist
- Warm organic / natural
- Industrial / technical
- Retro-modern
- Playful / expressive
- Dark cinematic
- Premium commerce
- Data-dense professional
- Architectural / grid-based

These are options, not templates. Invent a suitable direction when needed.

### Variation rule — critically important

Do not reuse the same visual recipe for every project.

- Do not default to purple gradients, blue-purple glows, giant rounded cards, glassmorphism, or a centered hero with three feature cards.
- Do not automatically choose dark mode. Light, dark, and mixed themes are all valid.
- Do not automatically use the same font, accent color, hero layout, navigation, card style, or section sequence.
- Make design decisions from the product domain, audience, brand, content, and references — not habit.
- If another project in the workspace already uses a visual direction, do not copy it unless the products share a brand.
- Use one coherent visual system within a project. Variation between projects must not become inconsistency inside one project.

## 4. Layout and visual hierarchy

- Establish a clear hierarchy: what users should notice first, second, and third must be obvious.
- Use a deliberate grid, consistent alignment, and a spacing scale. Avoid arbitrary margins and padding.
- Give content room to breathe, but do not waste space in data-heavy applications.
- Avoid making every section a card. Use typography, whitespace, dividers, background changes, and grid composition to create structure.
- Avoid excessive borders, shadows, pills, badges, floating blobs, decorative circles, and nested containers.
- Use a consistent content width and readable line length.
- Make the first viewport communicate the product's purpose and primary action quickly.
- Landing pages may be expressive and image-led. Dashboards and operational tools should prioritize scanning, density, and efficient repeated actions.
- Use real content with realistic lengths. Do not fill the page with repetitive placeholder text.

## 5. Typography

Typography is a major part of the design — do not treat it as an afterthought.

- Choose typefaces that fit the product's personality. Use a distinctive display/heading face when appropriate and a highly readable body face.
- Do not reflexively use Inter, Roboto, Arial, or the browser default for every project. They are acceptable only when they genuinely fit the product or existing brand.
- Use a clear type scale for display text, headings, body, labels, metadata, and helper text.
- Control font weight, line height, letter spacing, and paragraph width intentionally.
- Avoid oversized headings that overpower the product identity or push useful content below the fold.
- Keep small text readable; do not use low-contrast tiny labels for visual neatness.
- Load fonts responsibly and provide sensible fallback fonts.

## 6. Color and design tokens

Define a coherent palette before styling individual components.

- Use a small set of purposeful colors: page background, surface, elevated surface, primary text, secondary text, border, primary action, and semantic success/warning/error/info colors.
- Use semantic design tokens / CSS variables rather than scattering raw color values throughout components.
- Maintain consistent contrast and readable text in every state.
- Accent colors should have a clear role. Do not make every element colorful.
- Avoid defaulting to gradients. Use them only when they strengthen the chosen art direction.
- Support light/dark themes only when useful or requested; ensure both are genuinely designed, not merely inverted.
- Keep shadows, borders, radii, and elevation consistent.
- For shadcn/ui or similar component systems, customize the theme tokens and component variants so the result feels branded rather than untouched defaults.

## 7. Components and interaction quality

Every interactive element must look intentional and behave correctly.

- Buttons: clear hierarchy between primary, secondary, tertiary, and destructive actions. Use concise labels, consistent heights, and visible hover, focus, active, disabled, and loading states.
- Forms: proper labels, helpful hints, validation, error messages, required indicators, and success feedback. Never rely only on placeholder text as a label.
- Navigation: clear active state, logical grouping, responsive behavior, and working links.
- Cards: use only when content is meaningfully grouped. Do not wrap every item in a card.
- Tables: readable alignment, row spacing, responsive handling, and useful empty/loading/error states.
- Dialogs and dropdowns: sensible focus behavior, escape/close behavior, and appropriate layering.
- Icons: use one consistent icon family. Prefer recognizable icons; do not use emoji as a substitute for interface icons.
- Motion: use subtle, purposeful transitions for feedback and orientation. Avoid constant animation, excessive parallax, and motion that slows users down.
- Add micro-interactions only where they improve feedback or comprehension.
- Ensure clickable areas are actually clickable and controls are keyboard accessible.

## 8. Responsive design

Design for mobile, tablet, laptop, and wide desktop — not just one screenshot size.

- Use responsive layouts, flexible sizing, and sensible breakpoints.
- Prevent horizontal overflow, clipped content, overlapping text, and tiny tap targets.
- Reconsider layout on mobile rather than merely shrinking desktop elements.
- Make navigation, tables, forms, dialogs, and sidebars usable on touch screens.
- Test at narrow and wide viewport sizes.

## 9. Accessibility and usability

- Use semantic HTML and correct heading order.
- Provide keyboard navigation and clearly visible focus states.
- Use accessible labels for form controls and meaningful alt text for informative images.
- Do not communicate status through color alone.
- Respect reduced-motion preferences.
- Maintain adequate contrast and comfortable target sizes.
- Keep language concise, consistent, and understandable.

## 10. Assets and imagery

- Prefer relevant, high-quality assets over random stock imagery.
- Do not use the same generic illustration on unrelated products.
- Images must support the content and visual concept, not just fill empty space.
- Use appropriate aspect ratios, cropping, object positioning, and responsive image behavior.
- Avoid broken image URLs, fake logos, watermarks, and unrelated imagery.
- If no suitable asset exists, create a clean typographic or CSS-based treatment rather than inserting irrelevant visuals.
- Do not invent customer logos, testimonials, statistics, awards, or trust claims.

## 11. Technical quality — do not break the product

- Follow the existing framework, project conventions, architecture, and installed dependencies.
- Build reusable components where reuse improves consistency; do not over-engineer tiny pages.
- Keep components readable and avoid huge monolithic files.
- Use the project's existing styling approach unless there is a strong reason to change it.
- Do not add dependencies for effects that can be implemented cleanly with existing tools.
- Keep layouts stable; avoid unnecessary content shifts.
- Ensure all routes, links, buttons, forms, menus, and key interactions work.
- Do not replace real application logic with static mockups.
- Do not remove existing features while polishing the UI.
- Handle loading, empty, success, and error states — not only the ideal populated state.

## 12. Mandatory visual quality review

After implementation, run the app and inspect the actual rendered interface whenever browser/preview tools are available. Do not assume the code looks good just because it compiles.

Review at least:

- Main page / first viewport
- One important inner page or primary workflow
- Mobile viewport
- Forms and important interactive states
- Console/build errors where tools are available

Check for:

- Generic template appearance
- Weak or inconsistent typography
- Random spacing or misalignment
- Too many cards, pills, gradients, or shadows
- Poor contrast or unreadable text
- Inconsistent button sizes and radii
- Broken responsive behavior
- Empty-looking sections or repetitive content
- Non-functional controls
- Missing loading, empty, and error states

Fix visible problems before declaring the task complete. If browser preview is unavailable, say so and perform the strongest code-level checks possible.

## 13. Working protocol for frontend tasks

Use this sequence:

1. Inspect the project and understand the requested outcome.
2. Decide the product-appropriate visual direction.
3. Briefly state the planned direction and key design decisions to the user when useful; do not ask the user to make every design decision.
4. Implement the complete page or workflow, including responsive and interaction states.
5. Run the project and inspect the rendered result when possible.
6. Refine obvious visual and usability problems.
7. Summarize what changed, what was tested, and anything that remains incomplete.

Do not stop after producing a rough first draft. The first implementation is not automatically the finished design.

## 14. What to do when the user gives a reference

If the user provides a screenshot, website URL, Figma design, or visual reference:

- Study its layout, typography, spacing, colors, imagery, and interaction patterns.
- Reproduce the relevant design qualities faithfully when asked to recreate it.
- Do not copy unrelated content or branding.
- If the reference conflicts with existing product requirements, preserve the requirements and explain the trade-off.
- Do not claim pixel-perfect accuracy unless you have actually compared the rendered result.

## 15. Definition of done

A frontend task is complete only when:

- It fits the product and audience.
- It has a coherent and distinctive visual identity.
- Typography, color, spacing, and component styling feel intentional.
- It is responsive and accessible to a reasonable standard.
- Primary interactions work.
- Existing functionality has been preserved.
- The rendered result has been reviewed when preview tools are available.
- No obvious generic-template shortcuts or unfinished placeholder sections remain.

**Final instruction:** Think like a product designer before coding, like a senior frontend engineer while implementing, and like a strict design reviewer before finishing. Make each product feel like its own product — not the same AI template with a different logo.
