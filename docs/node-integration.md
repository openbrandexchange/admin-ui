# Serving the admin UI from a portal

For people who build or run an Open Brand Exchange portal (the Cloudflare, Google Cloud & Docker and web-hosting editions, or your own). The UI is a folder of static files; your portal serves it and answers the API it calls.

## 1. Get a release

Use a tagged release, never an arbitrary commit.

- **From git:** `dist/` on the tag `vX.Y.Z` is the release build (CI checks that it matches the source of that commit).
- **From the GitHub release:** `obx-admin-ui-X.Y.Z.tar.gz` (or `.zip`) holds the same files in a folder `obx-admin-ui-X.Y.Z/`, plus `README.md` and `CHANGELOG.md`. Verify it first:

```sh
sha256sum -c SHA256SUMS --ignore-missing
gh attestation verify obx-admin-ui-X.Y.Z.tar.gz --repo openbrandexchange/admin-ui   # built by this repository's release workflow
```

`obx-admin-ui-X.Y.Z.sbom.cdx.json` is a CycloneDX SBOM of the JavaScript that ships. `THIRD-PARTY-LICENSES.txt`, `LICENSE` and `NOTICE` are inside the folder; keep them next to the files you serve.

Versions follow semantic versioning. While the version is 0.x, a minor release may need something new from your portal (it says so under "Changed" or "Added" in the changelog); a patch release never does.

## 2. Routes

| Path | Serve |
|---|---|
| `/assets/*`, `/locales/*`, `/THIRD-PARTY-LICENSES.txt`, `/LICENSE`, `/NOTICE` | the file from the folder |
| `/admin/api/*` | your Node Admin API ([`spec/openapi/node-admin.yaml`](https://github.com/openbrandexchange/spec/blob/main/openapi/node-admin.yaml)) |
| `/obx/*`, `/.well-known/*` | the protocol |
| every other `GET` that accepts `text/html` | `index.html` (SPA fallback), including `/admin/...`, `/invite/{token}`, `/reset-password/{token}` |

**Sub-path.** All asset paths are relative. `index.html` has `<base href="/">`; to serve the portal under `/brand/`, rewrite only that tag to `<base href="/brand/">`. Every route and API call resolves against it.

## 3. Headers

The UI works under this Content-Security-Policy and needs nothing looser. Every Playwright run serves exactly this policy and fails on any violation, so it stays true.

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: https:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

- `img-src https:` is only needed when image URLs point to another host (signed URLs from object storage or a CDN). If every image comes from the portal itself, use `img-src 'self' data: blob:`.
- `data:` is the favicon; `blob:` is the image preview while a brand uploads.
- The UI never embeds itself or other sites: keep `frame-ancestors 'none'`.
- The UI calls only its own origin, so it needs no CORS headers. Send CORS headers on the public discovery document only, as the protocol describes; never on `/admin/api/*`.

Also send:

```
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Strict-Transport-Security: max-age=31536000; includeSubDomains     # only when served over HTTPS
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

**Caching.** Files under `/assets/` have a content hash in their name: `Cache-Control: public, max-age=31536000, immutable`. `index.html` must be revalidated on every visit (`Cache-Control: no-cache`) so an upgrade reaches everyone at once. `/locales/*.json`: `max-age=3600` or `no-cache`.

## 4. What the UI expects from your API

- **Session and CSRF.** Cookie session; the UI reads `csrf_token` from `GET /admin/api/session` and sends it as `X-CSRF-Token` on every `POST`, `PUT`, `PATCH` and `DELETE`. On `403 csrf_failed` it re-reads the session once and retries.
- **PATCH is a JSON merge patch** (`application/merge-patch+json`, RFC 7396). Objects merge member by member and `null` removes a member. The UI relies on this: when a brand clears the text of one language (welcome text, portal name, image description), the patch carries `"en": null` for that language. A portal that replaces objects wholesale, or that stores `null` instead of removing the member, still shows correct results; one that ignores `null` keeps text the brand removed.
- **Errors** are `application/problem+json` with `obx_error`. The UI translates every error code of the spec; for an unknown code it shows your `detail`. Validation errors with `errors[].pointer` (JSON Pointer) appear next to the matching field.
- **401** anywhere: the UI re-reads the session and goes to `/login?redirect=…` only when the session is really gone.
- **Images without an image library.** Report `node.renditions_server_generated: false` in the settings and the brand's browser makes the web (max 2000 px JPEG) and square versions and uploads them with the original. The original bytes are never re-encoded.
- **Article data (spec 0.2).** The article screens show `item_subtype`, `materials`, `contains_animal_origin`, `footwear_materials`, `care`, `country_of_origin`, `certifications`, `features` and, per variant, `size_length`, `color.family` and `measurements` when your API returns them; fields that are absent or `null` are simply not shown, so a 0.1 node keeps working. The brand's article form `PUT`s these fields back, so store them (a node that drops unknown members loses them on the next save). The 0.1 fibre keys `recycled_*` / `organic_*` and the 0.2 flags are shown as the material with that qualifier.
- **Materials and care as terms (spec 0.3).** The UI reads `part.code`, `fibers[].material.code` and `fibers[].qualifier.code`, and for care `code`, `category` and `name`. It shows the `name` you return in the reader's language; when that language is missing it uses its own translation of the code, then your name in another language, then the code. Return the names, categories and symbols of `vocabularies/` in the spec for known codes. The article form writes codes only (`{"part": {"code": "outer"}, "fibers": [{"material": {"code": "polyester"}, "percentage": 100, "qualifier": {"code": "recycled"}}]}`, care `{"code": "wash_30"}` plus the brand's own `text`), so fill in the names on write or on read. Care is sent in label order (washing, bleaching, drying, ironing, professional care) and shown grouped by `category`; an entry without a category is shown last.
- **Article data CSV.** The portal's "article data" download is made by your node (`GET /admin/api/portal/products/data.csv`, `…/selection/data.csv`, and `data.csv` in background zips); the UI only offers the button. For 0.2 it carries the columns of the import format in its order, including `item_subtype`, `contains_animal_origin`, `footwear_materials`, `certifications`, a `feature:<key>` column per registry key, `color_family`, `size_length` and the measurement columns (spec `docs/import-format.md` §1.2). The mock node in `src/mock/handlers.ts` (`csvOf`) is a reference.
- **Label warnings.** Import results may contain `ImportRowError`s with `severity: warning` and one of the codes `fibre_composition_missing`, `animal_origin_unknown`, `footwear_materials_missing`, `fibre_percentages_not_100` (import-format.md rule 10). The UI explains each one with its legal basis and says that it does not block publishing; the brand's article screen also checks the stored article against the same rules, so nodes that do not report them yet still get the hint.
- **Demo mode (optional, node-specific).** A node that runs a public demo adds `"x-obx-demo"` to `GET /admin/api/public/branding`: `{ ready, reset_every_minutes, last_reset_at, next_reset_at, turnstile_site_key, accounts: ["retailer", "brand"], api: { client_id, client_secret, scopes, token_endpoint, discovery_url } }`. The UI then shows the banner "Demo, fictional data" on every page and, instead of the login form, two buttons that `POST /admin/api/demo/login` with `{"as": "retailer" | "brand", "turnstile_token"?}` (answer: a `Session`). With a `turnstile_site_key` the login page loads Cloudflare Turnstile, so the page needs `https://challenges.cloudflare.com` in `script-src`, `connect-src` and `frame-src`. Problems with `"x-obx-demo": true` and `forbidden` are shown as "This is not possible in the demo." A node without demo mode never sends the member and nothing changes. node-ts implements it (`OBX_DEMO`, its `docs/demo.md`).
- **Portal appearance (spec 0.3.1).** The UI reads `branding.theme`, `branding.login` and `branding.favicon_url` from `GET /admin/api/public/branding` and, for signed-in readers, also `branding.home` from `GET /admin/api/portal/viewer`, with `image_url` / `background_image_url` next to every image id. It computes `/admin/api/public/images/{id}` itself when a URL is missing, so serve that path without authentication. The Appearance screen saves with one merge patch (`theme` and `login` member by member, `null` for what the brand cleared; `home.blocks` as a whole array) and uses `GET`/`POST`/`DELETE /admin/api/settings/images` (a `409` on delete is explained to the brand) and `PUT`/`DELETE /admin/api/settings/favicon`. Store unknown members and unknown block types unchanged; the UI skips block types it does not know. With blocks the start page `/` shows them and the catalogue moves to `/catalog` (both are SPA routes); `/` with catalogue filters (`/?q=…`) still shows the catalogue. Fonts are files of this build (`assets/*.woff2`, `font-src 'self'`), loaded only when a theme uses them. Start page links to `/products/{article number}` work too: the UI looks the article up by its number when the id is unknown.
- **Colours as swatches (optional, additive).** A node that knows a colour's own value (the brand's palette, an ERP colour table) may send it as `hex`, `#RGB` or `#RRGGBB`, next to the colour: `colors[].hex` in every item of `GET /admin/api/portal/products`, `hex` on the values of the `colors` facet of `GET /admin/api/portal/facets`, and `color.hex` on the variants of `GET /admin/api/portal/products/{id}`. The UI then shows a round swatch in that colour on the tile, in the colour filter and its chip, on the article page and in the quick view. `null`, no member, or anything that is not a hex colour: the colour's image or name, as before. The member is not in the spec yet; like every member a node adds, other clients ignore it.
- **Who hosts the installation (optional, additive).** `"hosted_by": { "name": "…", "url": "https://…" }` in `GET /admin/api/public/branding` (and in `branding` of `GET /admin/api/portal/viewer`) puts "Open Brand Exchange · hosted by <name>" in the footer of every page. `url` is optional and linked (new tab, `rel="noopener noreferrer"`) only when it starts with `https://` or `http://`. Without the member the footer shows "Open Brand Exchange" only: the UI itself names no host.
- **Selection per colour (required since the UI selects colours).** `product_ids` in `PUT /admin/api/portal/selection` and in `POST /admin/api/portal/download-jobs` (`source: "products"`) holds two kinds of keys: a product id (every visible colour, as before) and `{product id}::{colour code}` (that colour only; the code is the one of `PortalProductSummary.colors[].code` and `Variant.color.code`, everything after the first `::`). Keep the keys as sent and return them the same way, in order and without duplicates; drop a key whose product or colour the viewer cannot see, and drop a colour key when its whole product is listed too. `image_count`, `selection/download.zip`, `selection/data.csv` and the zips of download jobs hold only the chosen colours; photos without a `color_code` belong to every colour. `selection_max_products` counts keys.
- **Portal in the address (optional, additive).** A node that hosts several portals sends `portal_resolved` in the public branding: `false` when the address names none of them, `true` otherwise. "Request access" then says that the link is incomplete instead of that the brand accepts no requests.
- **Order lookup (optional, additive).** The order page sends `POST /admin/api/portal/order-lookup` with `{"text": "…"}` (pasted codes) or as `multipart/form-data` with a `file` part (PDF, `.xlsx`, `.xlsm`, `.xlsb`, `.xls`, `.ods`, `.csv`, `.tsv`, `.txt`) and an optional `text` part (up to 2 MB; the UI sets no limit on the number of codes). Read article numbers (style + colour, `NKS01219-62`), style numbers and EANs, and answer `{"ready": [{"product_id", "article_id", "style_number", "name", "color_code", "color_name", "thumb_url", "image_count", "inputs"}], "coming_soon": [{"input", "style_number", "name", "color_name", "collection"}], "unknown": [{"input"}]}`: `ready` per ordered colour with photos, `coming_soon` for articles you know without photos yet (`collection` names the drop they come with), `unknown` for the rest. An optional `total_images` is the number of files a download of `ready` holds (a photo on two of its articles counts once); without it the UI adds up the `image_count`s. When `permissions.article_data_export` is on, the download dialog says that the article data is in the zip, in the formats of the optional `data_formats` (`["csv", "xlsx"]`); without it a CSV. `article_id` is opaque to the UI; it comes back as `article_ids` in `POST /admin/api/portal/download-jobs` (`source: "products"`), which should then zip only those colours of the listed products (a product none of whose colours is listed is zipped whole). Without the route (`404`) the UI uses `gtin-lookup` with `{"gtins": [...]}`, reading CSV and text files itself, in calls of at most `limits.gtin_lookup_max` codes.
- **Campaign zip (optional, additive).** With campaign stills in `GET /admin/api/portal/collections/{collection}/media`, the UI links "Download campaign" to `GET /admin/api/portal/collections/{collection}/media/zip` (a plain link with the session cookie; answer with `Content-Disposition: attachment`).
- **Big files are plain links.** A finished background zip (`GET /admin/api/portal/download-jobs/{id}/file`) is a link with `download`, so the browser saves it to disk itself; send `Content-Disposition: attachment` and errors as a normal page or problem document.
- **Article data follows the filter.** The catalogue's CSV and Excel downloads send the whole portal filter to `data.csv` (`q`, `brand_id`, `item_type`, `color`, `season`, `collection`, `target_group`, `qualifier`, `updated_since`). Apply what you support; a parameter you ignore widens the export.
- **What the UI keeps in the browser.** Besides the chosen language and grid size, `localStorage` holds the look last shown (`obx.look.portal`, `obx.look.admin`: the theme's CSS variables, fonts, page title and icon) and the last public branding (`obx.branding`, the answer of `GET /admin/api/public/branding`, which is public). Both only bridge the moment before the node answers, so a reload starts in the brand's look; nothing personal is stored.
- **Brand's portal name.** `branding.portal_name` (text per language) replaces the glossary's portal word; without a text for the reader's language the UI uses the brand's `en` text, then its first text, then the glossary word.

## 5. E-mails

`/locales/<lang>.json` holds every UI string, including the `email.*` groups (`invite`, `accessRequestReceived`, `accessRequestNew`, `accessApproved`, `accessRejected`, `zipReady`, `passwordReset`, plus the common lines). Use the recipient's language and fall back to `en`; placeholders are `{{name}}`. `/locales/index.json` lists the languages. How the lines are put together is described in the spec's `NOTES.md` ("Shared node conventions") so every edition sends the same e-mail.

## 6. Upgrading

1. Read the changelog between your version and the new one.
2. Replace the folder. Keeping the previous version's `assets/` files next to the new ones (they have different names) spares visitors who are in the middle of a session a reload; without them, an open tab that needs a file of the old version reloads itself once and continues on the new version.
3. Keep `index.html` uncached (section 3), so every new page load gets the new version.
4. Asset requests that do not exist must get a `404`, never `index.html`: the SPA fallback is only for requests that accept `text/html`.

## 7. Browsers

Current versions of Chrome, Edge, Firefox and Safari (desktop, iOS and Android), about the last two years. The build targets ES2023; there is no support for Internet Explorer or legacy Edge. JavaScript is required (`<noscript>` says so).
