// The demo brand's colour card: the colour itself per colour code, as a node sends it in `hex`
// (additive to spec 0.3.1: PortalProductSummary.colors[].hex, FacetValue.hex on the colour
// facet, Color.hex). A real node takes these from the brand's palette or ERP colour table; the
// spec's fixtures have no such column, so the mock keeps its own card. A code that is not on
// the card gets no `hex` and the UI falls back to the colour's image.
const CARD: Record<string, string> = {
  BLK: '#161616', // Ink
  BRN: '#4A2E22', // Espresso
  CHR: '#3A3D42', // Graphite
  COG: '#9A5B2E', // Saddle
  IND: '#2B3A67', // Rinse Indigo
  NVY: '#1B2A4A', // Midnight
  OAT: '#D8CBB5', // Oat Melange
  OLV: '#5B6341', // Moss
  RST: '#B4532A', // Terracotta
  WHT: '#F4F1EA', // Ivory
  YLW: '#E0A526', // Saffron
}

export const mockColourHex = (code: string | null | undefined): string | null => CARD[String(code ?? '').toUpperCase()] ?? null

/** Who runs the demo installation, for the footer ("Open Brand Exchange · hosted by …"). Fictional. */
export const MOCK_HOSTED_BY = { name: 'Atelier Cloud', url: 'https://atelier-cloud.example' }
