# Changelog

All notable changes to the admin UI. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/): while the version is 0.x, a minor release may change what a node has to serve or support; a patch release never does.

Each release on GitHub has `obx-admin-ui-<version>.tar.gz` and `.zip` (the static `dist/` build plus this changelog), a CycloneDX SBOM of the runtime dependencies and `SHA256SUMS`. `dist/` on `main` and on every tag is the same build.

## Unreleased

The retailer portal, steadier and tighter. Two additive members a node may send (neither is in the spec yet; a node that sends neither sees no difference): a colour's own `hex`, and `branding.hosted_by`.

### Added

- **Real colour swatches.** When a node sends a colour's `hex` (`#RGB` or `#RRGGBB`, from the brand's palette or ERP colour table) the portal shows a round swatch in that colour: on the article tile (instead of a zoomed-in piece of the photograph), beside the colour name in the colour filter and on its chip, as the colour choice on the article page (when every colour has one) and in the quick view, and in the sizes table. Read from `PortalProductSummary.colors[].hex`, `FacetValue.hex` (colour facet) and `Color.hex`. Without it, or with anything that is not a hex colour, the image or the name is shown as before.
- **Footer: "Open Brand Exchange · hosted by <name>".** `branding.hosted_by` (`{ name, url? }` in the public branding and the portal viewer) names who runs the installation, in the footer of the portal, the public pages and the brand admin. `url` is linked only when it is an `http(s)` address. Without the member the footer shows the project name only; the UI never assumes a host. New text `common.hostedBy` in all 25 languages; `common.worksWith` is gone (the footer now shows the project's name as it is).
- **Download an order.** The "EAN list" is now "Order": drop the order itself (PDF, Excel or CSV) or paste article numbers (`NKS01219-62`), style numbers or EANs. The answer comes in three groups: ready to download (thumbnail, style and colour, number of images), photos to follow (the brand knows the article; shown with the drop it comes with, instead of a false "not found") and not recognised. "Download my order" is the main action and asks for only the ordered colours. Uses the additive `POST /admin/api/portal/order-lookup` (JSON `{ text }` or multipart `file`) and `article_ids` in a download job; a node without them answers 404 and the UI falls back to `gtin-lookup` with the codes as a list.
- **The whole campaign of a collection.** Above the campaign row: "Campaign · 33 images · 1 film · 3 reels", **View all** (a gallery of every still, film and reel with arrow keys and a download per item) and **Download campaign** (`GET /admin/api/portal/collections/{collection}/media/zip`, a plain link). The row shows the film, the reels, six stills and a "+N" tile.
- `e2e/stability.spec.ts` measures layout shifts in a real browser: pages load without moving, a filter keeps the reader's place, the first selected article moves nothing.

### Changed

- **The selection is per colour.** Ticking one colour of an article selects that colour only, in the catalogue, on the start page, in the quick view, on the article page (chosen colours carry a check mark), from a campaign photo and from an order. "Select all" selects the colours the filter shows. **A node has to support this before it serves this version:** `product_ids` of `GET`/`PUT /admin/api/portal/selection` and of a download job may now hold `{product id}::{colour code}` next to a plain product id, which still means every colour (docs/node-integration.md). A node that drops such keys cannot keep a selection of articles with several colours.
- The retailer gallery follows the photo’s proportions and shows a thumbnail while the larger image loads. Portrait tiles and previews fill the frame with model photos, while the gallery keeps packshots fully visible.
- **One page column.** The portal's header, pages and footer share one column of 96 rem, so the filter rail, the grid and the article page stay one block on a wide monitor. The header is one fixed height (60 px, 56 px on a phone); the filter rail is 14 rem; form and list pages (selection, downloads, order) read in a narrower column. Small tiles are five across at full width (were six), page titles use one size on every portal page, buttons give a slight press, and state changes animate named properties only.
- The count of articles sits on one line with the chosen filters, above the grid; the selection's count is always in the navigation (a quiet 0 until something is chosen).

### Fixed

- **An order of any length and from any program.** The order page no longer counts every word of a pasted order as a code and no longer refuses more than 2000 of them: it shows the number of pasted lines and stops only at 2 MB of text, the size a node takes. A dropped file that is no order says so instead of doing nothing, and `.tsv`, `.ods`, `.xlsm` and `.xlsb` are accepted. A found colour links to that colour of the article, and the download dialog counts a photo on two ordered articles once (the new optional `total_images` of `order-lookup`) and says that the article data is in the zip, and in which formats (the new optional `data_formats`, else CSV), when the brand allows its export. On a node without `order-lookup` a long order goes to `gtin-lookup` in parts, and a UTF-16 text file (Excel's "Unicode text") is read. New texts `portal.ean.lines` and `portal.ean.withData` in all 25 languages; `portal.ean.detected` and `portal.ean.tooMany` are gone.
- **"Request access" without a portal in the address** says that the link is incomplete, instead of claiming that the brand accepts no requests. A node that hosts several portals sends `portal_resolved` (`true` or `false`) in the public branding; without it the UI takes a branding with no brands, logo or open requests as "no portal". New texts `request.noPortalTitle` and `request.noPortal` in all 25 languages.
- **Excel and CSV follow the filter.** "Article data" in the catalogue sends the whole filter, the collection included: with Drop 1 chosen the download holds Drop 1 only.
- **Finished background zips download straight to disk** (a plain link) instead of being read into the browser's memory first, which failed for zips of several GB.
- The background zip dialog no longer offers "Include article data (CSV)": the article data always goes along when the brand allows its export.
- **The preview banner's way back** no longer sends a retailer session to `/admin` (which redirected straight back to the portal): an admin goes to the brand admin, a host app's preview back to the page that opened it (or `/app/leveren` under `/obx-portal/`), otherwise there is no link. Dutch says "merkportaal".
- Long filter groups (colours, collections) show their first eight values and "View all" instead of a scrolling list inside the scrolling filter rail.

- **Choosing a filter or typing in the search box no longer sends the page back to the top**, and the first chosen filter no longer pushes the grid down.
- **No flash of the default look.** The look, title and icon last shown in this browser are applied before anything renders, the theme is applied before the first paint instead of after it, and the login page and the portal's frame use the public branding this browser already has. A first visit waits for the branding instead of drawing the page twice. Signing in no longer blanks the login page for a moment.
- **Pages load in place.** The catalogue, the start page's article rows, the article page, the quick view and the selection hold the room of what is loading (the same frames and lines) instead of a spinner that the content then pushes away; the filter rail holds the room of its groups; the footer comes with the page. In the portal the scrollbar's room is always reserved, so a page that grows past the window does not shift sideways.
- Images fade in once loaded and a broken image gives way to a placeholder; the second image on a tile only shows once it has loaded (hovering used to blank the tile first).
- The search box follows the address: opening the catalogue from the navigation, a start page tile or "back" clears or fills the box instead of the old text coming back by itself.
- The article page starts with its own first colour when another article is opened (it kept the previous article's colour and could show no images), keeps the main image's size when a colour has one image and another has several, and its "no images" note spans the page by the portal's width, not the window's.
- Selecting the first article no longer makes the page longer; the selection's rows keep their height while the articles load one by one; the count in the navigation no longer moves the other links.
- On a phone the login page's image band keeps its height on short pages (a gap opened under it).
- Filter groups: the title sits with its own options instead of under the rule above it.

## [0.3.1] - 2026-11-21

Portal appearance, following spec 0.3.1 (Node Admin API: `branding.theme`, `branding.login`, `branding.home`, branding images and the favicon). Additive: a node without these members shows the default look, which is new as well. The mock, tests and examples use the spec's new test data, MAISON NOOR.

### Added

- **Appearance** (brand admin, spec 0.3.1): the brand gives its portal its own look without code, with a live preview of the real retailer screens (computer or phone) before saving. Colours (main, highlight, background, panels, text) with a warning when text would be hard to read (WCAG AA) and readable button text chosen automatically; light, dark or following the device; ten bundled fonts for headings and text (SIL OFL, self-hosted, loaded only when used); corners, article grid size, tile style, image fit and background; logo and browser icon. The login page: form in the middle or beside an image, with a title and text per language. The start page: blocks to add, reorder (drag, or arrow keys on the handle), duplicate and delete — large image, image tiles, text, image and text, articles (newest, a filter, or picked), notice, contact person — with texts per language and links to catalogue filters, an article or an https address. An image library (upload, see what is in use, delete). Leaving with unsaved changes asks first. The editor's texts are a separate file per language, loaded only with the editor.
- **Start page for retailers**: when the brand has blocks, `/` shows them and the catalogue is at `/catalog`; without blocks nothing changes.
- **Quick view** in the catalogue and on the start page: images, key data, sizes and EANs, add to the selection, open the article.

### Changed

- **A new default look**: image-led article grid in three sizes (small, medium, large), the next image of the same colour on hover, colour swatches that switch the image, chosen filters as removable chips, filters that stay in view on a wide screen and open as a sheet on a phone. The article page has a large gallery with zoom (click) and a full-screen view with arrow keys. Navigation is quieter; headings use the brand's display font.
- **Branded login page**: the brand's image, title and text (Appearance), centred or split.
- Logo and colours moved from Settings > Brand to Appearance; `accent_color` is still read and is kept equal to the main colour.
- The mock opens as a themed demo showroom (`?mock=reset`); `?mock=plain` shows the default look.
- Bundle budget: one language may be 27 kB (was 25 kB) for the new retailer texts.
- The mock, tests and examples use the spec's new fictional brand MAISON NOOR (spec 0.3.1 fixtures) instead of Kestrel: brands `maison-noor` and `noor-atelier`, article numbers `MN-`/`NA-`/`ML-`/`MX-` instead of `KO-`/`KT-`/`KL-`/`KX-`, domains `maison-noor.example`. Demo log-in: `admin@maison-noor.example` / `noor-admin-2026` and `buyer@shop.example` / `noor-shop-2026`; setup code `NOOR-SETUP`.

- Development tooling: Bun installs the dependencies and runs the scripts (`bun install`, `bun run …`, `bun.lock` instead of `package-lock.json`), and oxlint replaces ESLint for lint and type check (`.oxlintrc.json`). The build is the same; only `dist/NOTICE` now says `bun run mock`.

## [0.3.0] - 2026-11-17

Materials and care as terms with names, following spec 0.3.0 ([proposal 0004](https://github.com/openbrandexchange/spec/blob/main/docs/proposals/0004-terms-with-names.md)). **Breaking for nodes**: the article form writes the 0.3 shapes, so a node has to accept them (a 0.2 node's answers are still read).

### Changed

- **Composition and care show the names the brand's node returns** in the reader's language: "95% Katoen (Biologisch)", the part name ("Voering: 100% Polyester (Gerecycled)") and the care instruction ("Wassen op 30 °C"). Where the node has no name in that language, the UI uses its own translation of the code, then the node's name in another language, then the code. The brand's own care text ("Wash inside out") is shown after the instruction.
- **Care instructions are grouped by category** in label order: washing, bleaching, drying, ironing, professional cleaning. Codes the vocabulary does not know come last.
- **The article form's composition is picked, not typed**: per part, a percentage, a material and its sustainability claims, from the spec's vocabularies, with "Add material" and "Add part". **Several claims per fibre**: a row of tick chips under each material ("Sustainability · tick all that apply": organic, in conversion, recycled, pre-consumer, post-consumer, regenerative), keyboard operable, wrapping on a phone; saved as `qualifiers` in the order ticked. They replace the separate recycled and organic marks. Codes outside the vocabularies that an article already has stay selectable. The form sends codes only; the node fills in the names. Care is saved in label order, and the brand's own care text is kept.
- **A material without a percentage** (spec 0.3, `percentage: null`): the article form leaves the percentage empty ("Leather" on a bag), the article page shows "Outer fabric: Leather", and "percentages do not add up" only applies when every fibre of a part has one (or the stated ones exceed 100).
- **New sizes get a stable ID**: the size dialog proposes `<article number>-<colour>-<size>[-<second size>]` ("Leave empty to use KO-1001-RED-XL"), never the EAN, so the EAN can be added or corrected later; an existing size shows its ID as fixed. The EAN of a size can now always be changed.
- **Extension members (`x-<vendor>-…`) are kept** when the article form or the size dialog saves (on the article, its parts, fibres and care entries, the size, its colour and measurements): a PUT no longer drops what an ERP stored.
- **Content languages with script or region**: Settings > Portal takes another language tag next to the 25 (de-CH, zh-Hant, sr-Latn-RS, es-419), written in canonical case (`ZH_hant` → `zh-Hant`).
- **Composition reads "Polyester (Recycled, Post-consumer)"**: every claim of a fibre in the reader's language, in the brand's order.
- The API types are generated from spec 0.3.0 (`materials` terms with `material` and `qualifiers`, care with `category`, `symbol` and `name`; the portal filter `qualifier` and facet `qualifiers`). Answers with the first 0.3 draft's single `qualifier`, in the 0.2 shape (`fiber` with `recycled`/`organic`) and with the 0.1 keys `recycled_*`/`organic_*` are read as the material with those qualifiers.
- **Focus is kept after actions**: a button that is saving stays focusable (`aria-disabled` instead of `disabled`), saving an article gives focus back to Save, "Add material"/"Add part" move to the new row and removing one to the row before, "Clear filters" keeps focus in the filters, and when a focused control disappears (emptying the selection) focus goes to the start of the content instead of the page.
- `npm run dev` proxies to a node on http://localhost:8080 without settings (`OBX_NODE_URL` for another address); README "Run it locally" starts with `npm install && npm run mock`.
- Glossary version 0.3.0, in step with the spec's glossary.
- Mock mode follows spec 0.3's import rules (spec e4478f0): which variant a row is (`variant_id`, else the EAN within the article, else the default ID; `gtin_conflict` for an EAN of another article; a second row for the same variant is refused), a fibre without a percentage, the decimal comma as an error (`materials: decimal comma`), `material_unknown` warnings; the Kestrel sizes have their default IDs (`KO-1001-NVY-M`) and KO-1005 is `outer: leather`. Tested against the spec's `fixtures/imports/id-*.csv` (`tests/import.test.ts`).
- Mock mode: the mock node filters on `qualifier`, sends the `qualifiers` facet with the vocabulary's names, reads and writes `100% polyester (recycled) (post_consumer)` in imports and the CSV, and stores codes and answers with the names, categories and symbols of the spec's vocabularies (copied by `npm run sync-fixtures`, which now also copies `vocabularies/`). The demo data is stored under a new key (`obx.mock.v4`).

### Added

- **Demo mode** for nodes that run a public demo (`x-obx-demo` in the public branding, see docs/node-integration.md §4): the banner "Demo, fictional data" on every page, one-click "View as retailer" / "View as brand" instead of the login form (with Cloudflare Turnstile when the node gives a site key), the public read-only API key, and "This is not possible in the demo." for refused actions. In the 25 languages.
- **Retailer portal: filter "Sustainability"** on material claims, from the node's `qualifiers` facet (names in the reader's language, in the vocabulary's order; hidden when the node sends no such facet). Several at once, in the address (shareable, survives reload), counted on the phone's "Filters" button and sent with "Download all".
- On a phone, "Show results" under the filters closes them and jumps to the articles.
- Messages for `material_unknown` ("Material not in the list"), `qualifier_deprecated` and the error `idempotency_key_reused`, in the 25 languages.
- The claims "in conversion", "pre-consumer" and "post-consumer" and the qualifier "regenerative", the editor's words and its error message in all 25 languages.
- Tests: unit tests for several qualifiers (parse, format, normalise, repeats); app tests for editing two claims and for the portal filter with two values; Playwright `e2e/qualifiers.spec.ts` (both flows, keyboard, axe) and **`e2e/ux-hunt.spec.ts`**, which walks every screen of both roles at desktop and phone width and fails on sideways scrolling, text cut off on buttons, tap targets under 24 px, controls without a name, console errors, broken images, untranslated keys and lost focus (`npm run e2e:hunt`).

### Removed

- The materials notation in the article form ("outer: 65% cotton, …") and its hints. The import file keeps the notation (`100% cotton (regenerative)` is new in spec 0.3).

## [0.2.1] - 2026-11-12

Excel next to CSV ([spec import-format.md §5](https://github.com/openbrandexchange/spec/blob/main/docs/import-format.md#excel)). The node converts a workbook itself; against a node without the Excel import an upload of a `.xlsx` is refused by the node as before.

### Added

- **Imports accept `products.xlsx` and `assets.xlsx`** wherever a CSV is accepted (file picker, drag and drop, inside a zip); `.xls`, `.xlsm`, `.ods` and `.numbers` get a hint to save as an Excel workbook first. The upload card links the Excel templates (openbrandexchange.com/downloads/products.xlsx and assets.xlsx) next to the empty CSV template and always shows the image naming rule (KO-1001_NVY_1.jpg).
- **Import problems by row and column in plain words**: "Row 12, column EAN (C)", from the row, the column and the `detail` locator a node sends for a workbook; column names are the field labels of the reader's language. Sorted by row (the place shown once per cell) or by problem; "Download list (CSV)" saves every problem (all pages) in the reader's delimiter.
- Messages for `workbook_invalid`, `workbook_unsafe`, `workbook_sheet_missing`, `workbook_too_large` and for Excel conversion errors (an error value such as `#N/A`, a formula without a saved result).
- **Retailers: "Article data (Excel)"** next to the CSV on the catalog and the selection: the CSV the node serves, written as a one-sheet workbook "Products" in the browser (text cells, so EANs keep leading zeros; bold, frozen header; deflated with `CompressionStream` where available, else stored). Same columns and rows as the CSV; the spec's reference conversion `tools/xlsx.mjs` turns it back into the identical CSV (tested).
- The retailer's article page shows the brand's own extra fields (`attributes`) under "Other details".
- All new texts in the 25 languages. Mock mode imports simple workbooks with Excel row numbers.

### Changed

- The language chunks of the build leave out the `email.*` strings (only nodes use them, from `dist/locales/`, which keeps them): about 1.3 kB less per language.
- The API types are generated from spec f6acec6 (four new error codes).

## [0.2.0] - 2026-11-12

Article data for fashion, shoes, bags and luggage, following spec 0.2.0 ([proposal 0002](https://github.com/openbrandexchange/spec/blob/main/docs/proposals/0002-product-data.md)). Additive: against a 0.1 node every screen works as before and the new parts stay hidden.

### Added

- **Label information on the retailer's article page**, in label order: composition per part with "recycled" and "organic", "Contains non-textile parts of animal origin" when the brand says so, footwear materials (upper, lining and sock, outer sole: leather, coated leather, textile, other materials), care instructions as text in label order, country of origin and certifications (scheme by its own name, licence number, whether the article or a material is certified). Only what the brand stated is shown.
- **Sizes with their measurements**: second size (jeans 30/32), colour family, and a column per measurement any size has (H × W × D, weight, volume and expanded volume, handle drop, strap length, laptop size, heel and shaft height, inside leg), in cm, kg, l and inch formatted for the reader's language.
- **Features** as readable labels: shell, wheels, lock, expandable, closure, laptop compartment, water resistance, detachable and adjustable parts, fit, sleeve length, neckline. Features outside the registry show with their own key.
- The article kind (`item_subtype`, for example "Cabin size" or "Ankle boot") as a tag next to the product type; the product type "Luggage".
- **Brand admin, article screen**: the same label information, measurements and features as retailers see them, and a notice when the label information is incomplete, with what is missing, why and the legal basis. The article form edits the kind, "non-textile parts of animal origin", the footwear materials and the certifications; materials accept `(recycled)` and `(organic)`. The size dialog edits the second size, the colour family and all measurements.
- **Label warnings in import results** (`fibre_composition_missing`, `animal_origin_unknown`, `footwear_materials_missing`, `fibre_percentages_not_100`): marked "Label", explained in plain words with the legal basis (Regulation (EU) No 1007/2011, Directive 94/11/EC), and stated to be warnings that do not block publishing.
- All new texts in the 25 languages; the legal line "Contains non-textile parts of animal origin" and the footwear words follow the official wording of each language. Certification schemes keep their own names (GOTS, OEKO-TEX® STANDARD 100, …).
- Mock mode: the spec's 0.2 fixtures (11 articles, among them the suitcase KO-1008, the laptop bag KO-1009 and the Chelsea boot KO-1010, with their images), and a checked import with label warnings in the import history. The mock's article data CSV has the 0.2 columns of the import format.

### Changed

- The API types are generated from spec 0.2.0. Materials are shown and saved with the 0.2 fibre flags: the 0.1 keys `recycled_polyester`, `organic_cotton` … read as the fibre with "recycled" or "organic".
- Saving an article or a size keeps the article data the form does not edit (features, attributes), so nothing a PIM or import sent is lost.
- The mock demo data is stored under a new key, so an open demo tab picks up the new articles.

### Fixed

- Mock mode: the catalog's article data download no longer answers "not found".

## [0.1.1] - 2026-09-28

### Fixed

- The file version picked in the "prepare a zip" dialog is the one the zip is made in. Each part of the page kept its own copy of the remembered choice, so a retailer who picked Web got originals.
- Website fields (setup wizard, brand settings, add retailer, access request) accept an address without `https://` and complete it when you leave the field. The add-retailer form checks the address inline instead of showing the node's raw message.
- An import with warnings only no longer says that rows with a problem were skipped.
- Approving an access request that asked for an API key offers "Show the key": a retailer who asked on the web page has no software that collects the key, so nobody could reach it before.
- After a wrong setup code, the refusal no longer shows up again on the next step once the right code is entered.
- A scheduled import with an `http://` address says it must start with `https://` instead of "points to a private network", and no longer shows the node's English detail with a `/config/url` code under it.
- A successful connection test shows its translated result once, not followed by the node's English sentence.
- Error boxes no longer show technical field codes such as `/config/url`.
- Checkboxes keep their size next to a long label.
- The not-found and error pages have their own main landmark, so screen readers can jump to their content.
- Clearing the text of one language (welcome text, portal name, image description) now really removes it. The UI sends `null` for that language in the merge patch; before, the node kept the old text.
- A scheduled import that changes from weekly to daily (or to hourly) no longer keeps the old weekday and time.
- The approval notice with the invitation link appears after approving an access request, also against a real node.
- An invitation link is never read again after it was accepted (a spent link no longer shows "no longer valid" right after creating the account).
- Phones showed a second "Log out" button in the retailer portal header.
- In the admin sidebar, "Log out" has its own row and no longer wraps next to the language picker.
- The brand admin overview no longer scrolls sideways on phones when retailer names are long.
- The invitation page names both the brand and the retailer the account is for.

### Added

- The setup wizard takes over a setup code from the address fragment (`/setup#code=…`), so a node's installer can open the wizard with the code filled in. The fragment never reaches the server.
- Settings → About this installation shows the cron address (and when it was last called) on nodes that report `settings.node.cron`.
- Inviting someone at a shop asks for the language of the e-mail, preset from the shop's country (a shop in Austria gets German).
- The scheduled-import form offers only the kinds of source the node reports in `settings.node.source_kinds` (the Portal for Cloudflare cannot open SFTP); all three when the node does not say.
- The admin's "Get started" list asks to set up e-mail while the node reports that it has none, and links to Settings → System: without e-mail, retailers get no invitations, access decisions or password links.
- Every screen that loads data shows a "Try again" button when loading fails (not for errors that would fail again, such as "not found"). The dashboard shows "—" for numbers it could not load instead of "…" forever.
- The catalog says when the selection is full instead of ignoring the tick; failed selection changes show an inline error.
- Blocking an account and removing the brand logo ask for confirmation first (unblocking does not). A logo over 5 MB gets an inline message instead of being ignored.
- Keyboard: a "Skip to content" link on every page, arrow keys in tab lists, focus moves to the new content after a page change and returns to the button that opened a dialog, a visible focus ring on article tiles, and scrollable tables and code blocks can be reached with Tab.
- A tab left open while the portal is upgraded reloads once to the new version instead of failing on a file of the old one.
- `dist/THIRD-PARTY-LICENSES.txt`, `dist/LICENSE` and `dist/NOTICE`, so every vendored copy carries its licences.
- [docs/node-integration.md](docs/node-integration.md) for portal implementers: routes, sub-paths, the Content-Security-Policy and other headers (every end-to-end test now runs under that policy), caching, API expectations, e-mails, upgrading, browsers.
- Release workflow (tag `v*`): archives, SBOM, checksums and a draft GitHub release. CI on every push and pull request: lint, typecheck, unit and component tests, all 25 languages, build, bundle size budget, `dist/` up to date, licence check, dependency audit, Playwright end-to-end and accessibility tests, and the API types and glossary checked against the spec.
- `SECURITY.md`, `CONTRIBUTING.md` (DCO sign-off), `CODE_OF_CONDUCT.md`, issue and pull request templates, Dependabot.

### Changed

- Downloads start as the web version until the retailer picks another one: ready for a webshop and much smaller than originals.
- Download texts no longer promise an e-mail (a portal without e-mail sends none); they point to Downloads.
- The invitation says the brand gave the shop access and invited you; several languages read "on behalf of the shop" before.
- The setup code hint no longer says the code is only in the log.
- The setup wizard says the company name is what retailers see at the top of every page, and that the first brand is just the first one in the catalog (it said retailers would see the brand).
- Secondary text is one shade darker, so it keeps a 4.5:1 contrast (WCAG AA) on the light grey backgrounds too.
- The API types are generated from the spec version that includes `branding.portal_name`.

## [0.1.0] - 2026-09-28

First release.

- The retailer portal: catalog with search and filters, article page, selection, EAN list, downloads of originals, web and square versions, article data as CSV, background zips for large sets, account and API keys for the retailer's software.
- The brand admin: dashboard, catalog and article editor (sizes and EANs, images, usage rights, AI provenance), imports with row-level problems, automatic upload (scheduled imports, access keys, ready-made recipes, notifications), retailers and their access, access requests, statistics, settings (brand and look, portal, defaults, team, account, system).
- Public pages: first-run setup, log in, password reset, invitations, request access.
- 25 languages (the 24 official EU languages and Norwegian Bokmål) with the project glossary, including the e-mail texts nodes send (`dist/locales/`).
- A mock mode that runs the whole portal API in the browser on the spec's fictional Kestrel Outfitters data.

[0.2.1]: https://github.com/openbrandexchange/admin-ui/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/openbrandexchange/admin-ui/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/openbrandexchange/admin-ui/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/openbrandexchange/admin-ui/releases/tag/v0.1.0
