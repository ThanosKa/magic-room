---
status: accepted
date: 2026-12-06
---

# A competitor's table row and sitemap date live on its entry; its /vs redirect stays in pruned.ts

Each `ICompetitorData` entry in `lib/seo/competitor-data.ts` holds its row in the `/alternatives` table (`alternativesRow`) and, when its page changes on its own, its sitemap date (`updatedDate`). A design page's own date sits in `COMBINATION_UPDATED_DATES` in `lib/seo/design-data.ts`, next to its intro, FAQs and deep dive, and reaches the page record as `updatedDate`. `app/alternatives/page.tsx` and `app/sitemap.ts` read these. The `/vs` redirects stay in `lib/seo/pruned.ts`. Counts and name lists in the copy stay hand-written. The built site did not change: the SEO parity diff and the served `sitemap.xml` are identical to the base.

## Why

Adding GenRoom (#87) touched seven files. The table row, the page date and the `/vs` redirect were kept away from the entry, so an agent could add the entry and miss one of them. With the row and date on the entry, adding a competitor means its entry, the hub copy, `public/llms*.txt`, and a `vsRedirect` line only if it gets no `/vs` page.

## Considered options

- **Table order from the `COMPETITORS` order:** rejected; the table lists RoomGPT, Interior AI, DecorAI, Reimagine Home, GenRoom, while `COMPETITORS` lists DecorAI and Reimagine Home before Interior AI. Reordering `COMPETITORS` changes the detail section, the ItemList JSON-LD and the rotated comparison links. Hence `alternativesRow.order`.
- **A slug list for the table order in the page:** rejected; it is one more place to edit for each competitor.
- **A required date on every competitor entry:** rejected; a pass over all competitor pages would then edit every entry. The surface date (`COMPETITOR_FACTS_2026_12`) stays the default and an entry's date replaces it.
- **Keep `ALTERNATIVE_PAGE_DATES` and `DESIGN_PAGE_DATES` in `app/sitemap.ts`:** rejected; the page and its date were in different files, which is what made them easy to miss.
- **The design date in `lib/seo/priority-pages.ts`:** rejected; that file decides which design pages are indexed, not what they say.
- **The `/vs` redirect on the entry (`vs: "page" | "redirect"`), with `next.config.ts` reading `COMPETITORS`:** tried and rejected; `next build` fails with "Cannot find module './lib/constants'". Next 16.0.10's config loader rewrites the `@/` imports of files the config imports to paths it then looks up from the wrong folder.
- **Relative imports along `competitor-data.ts` → `lib/constants.ts` → `types`:** rejected; it edits credit code for an SEO change, and the next `@/` import there breaks the build again.
- **Redirect inside the `/vs` route or `proxy.ts`:** rejected; it moves a config redirect into request handling, after Clerk, and the response could change.
- **A flag on the entry plus a test that it matches `pruned.ts`:** rejected; two places to edit, the same count as today.
- **Counts from `COMPETITORS.length`:** rejected; the hub title and H1 say "4" while five competitors are listed, so a computed count would change the site. Copy counts stay hand-written.
- **Name lists from the catalog (for example `Intl.ListFormat`):** rejected; the lists differ in order and wording from sentence to sentence, only the ItemList description follows the catalog order, and a new competitor still needs edits in the hub copy.
- **Generate `public/llms*.txt` from the catalog:** rejected; they are hand-written fact files on purpose.
