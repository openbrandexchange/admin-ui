// The portal's page column: one width for the header, every screen and the footer. Narrow enough
// that the filter rail, the article grid and the article page stay one composed block on a wide
// monitor instead of stretching from edge to edge. Container queries (the shell is the
// container), so the Appearance preview's phone frame lays out as a phone.
export const PORTAL_CONTAINER = 'mx-auto w-full max-w-[76rem] px-4 @[40rem]:px-6 @5xl:px-8'

/** Below the sticky header (3.75rem) with room to breathe: where sticky side columns stop. */
export const BELOW_HEADER = '@5xl:top-[5.25rem]'

/** A portal page's title: the brand's display face, one size on every screen of the portal. */
export const PAGE_TITLE = 'display text-3xl text-stone-900 @[40rem]:text-[2rem]'

/** Portal pages that are a form or a list (selection, downloads, EAN list, account) read best in a narrower column. */
export const READING_COLUMN = 'mx-auto w-full max-w-4xl'
