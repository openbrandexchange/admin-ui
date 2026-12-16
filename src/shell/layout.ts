// The portal's page frame: full-width fluid padding so the header, catalog grid, campaign bento
// and footer use the whole screen cleanly on wide monitors, while narrow reading/form screens
// opt into READING_COLUMN and product detail into DETAIL_COLUMN. Container queries (the shell is
// the container), so the Appearance preview's phone frame lays out as a phone.
export const PORTAL_CONTAINER = 'w-full px-4 @[40rem]:px-6 @5xl:px-8 @7xl:px-10'

/** Below the sticky header (3.75rem) with room to breathe: where sticky side columns stop. */
export const BELOW_HEADER = '@5xl:top-[5.25rem]'

/** A portal page's title: the brand's display face, one size on every screen of the portal. */
export const PAGE_TITLE = 'display text-3xl text-stone-900 @[40rem]:text-[2rem]'

/** Portal pages that are a form or a list (selection, downloads, EAN list, account) read best in a narrower column. */
export const READING_COLUMN = 'mx-auto w-full max-w-4xl'

/** Product detail stays composed on ultrawide monitors so gallery and specs never drift apart. */
export const DETAIL_COLUMN = 'mx-auto w-full max-w-[110rem]'
