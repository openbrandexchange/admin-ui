// Friendly names for the generated OpenAPI types (src/api/admin.d.ts). Everything that crosses
// the wire comes from the spec; only a few convenience shapes are added here.
import type { components } from './admin'

type S = components['schemas']

export type Problem = S['Problem']
export type ErrorCode = S['ErrorCode']
export type LocalizedText = S['LocalizedText']
export type Session = S['Session']
export type User = S['User']
/**
 * Who runs this installation, for the footer ("Open Brand Exchange · hosted by <name>").
 * Additive to spec 0.3.1 and optional: a node that does not send it shows the project name
 * only. `url` is linked only when it is an http(s) address.
 */
export interface HostedBy {
  name: string
  url?: string | null
}
/**
 * `portal_resolved` (additive): `false` when a node that hosts several portals could not tell from
 * the address which one is meant; the rest of the branding is then the host's own, not a brand's.
 */
export type PublicBranding = S['PublicBranding'] & { hosted_by?: HostedBy | null; portal_resolved?: boolean }
export type SetupInput = S['SetupInput']
export type Settings = S['Settings']
export type AdminProductSummary = S['AdminProductSummary']
export type AdminProductDetail = S['AdminProductDetail']
export type AdminAsset = S['AdminAsset']
export type IngestRecord = S['IngestRecord']
export type IngestResult = S['IngestResult']
export type ProductInput = S['ProductInput']
export type VariantInput = S['VariantInput']
export type AssetInput = S['AssetInput']
export type BrandInput = S['BrandInput']
export type Rights = S['Rights']
export type Provenance = S['Provenance']
export type Role = S['Role']
export type View = S['View']
export type Channel = S['Channel']
export type RenditionName = S['RenditionName']
export type Rendition = S['Rendition']
export type Materials = S['Materials']
export type Care = S['Care']
export type Measurements = S['Measurements']
export type Features = S['Features']
export type FootwearMaterials = S['FootwearMaterials']
export type Certifications = S['Certifications']
export type WarningCode = S['WarningCode']
export type ImportRun = S['ImportRun']
export type ImportRowError = S['ImportRowError']
export type ImportSource = S['ImportSource']
export type ImportSourceInput = S['ImportSourceInput']
export type Retailer = S['Retailer']
export type RetailerInput = S['RetailerInput']
export type AdminAccessRequest = S['AdminAccessRequest']
export type InviteResult = S['InviteResult']
export type ApiClient = S['ApiClient']
export type ApiClientWithSecret = S['ApiClientWithSecret']
export type IngestToken = S['IngestToken']
export type IngestTokenWithSecret = S['IngestTokenWithSecret']
export type IngestScope = S['IngestScope']
export type Scope = S['Scope']
export type WebhookSubscription = S['WebhookSubscription']
export type WebhookDelivery = S['WebhookDelivery']
export type DownloadEvent = S['DownloadEvent']
export type DownloadKind = S['DownloadKind']
export type Stats = S['Stats']
export type PortalBranding = S['PortalBranding'] & { hosted_by?: HostedBy | null }
export type PortalViewer = Omit<S['PortalViewer'], 'branding'> & { branding: PortalBranding }
/**
 * The colour itself, `#RGB` or `#RRGGBB`, from the brand's palette or ERP colour table.
 * Additive to spec 0.3.1 and optional: without it (or with anything that is not a hex colour)
 * the UI shows the colour's image or name as before.
 */
export interface WithHex {
  hex?: string | null
}
/**
 * Optional collection showcase fields (proposal 0012, additive to spec 0.3.1/0.4.0).
 * A node that does not send them gets the standard text pills and season inference.
 */
export interface WithCollectionShowcase {
  cover_url?: string | null
  video_count?: number | null
  season?: string | null
  released_at?: string | null
}
/** An article featured in a campaign image ("Shop the look", additive). */
export interface CollectionMediaArticle {
  product_id: string
  style_number: string
  name?: LocalizedText | null
  color_code?: string | null
  color_name?: string | LocalizedText | null
  thumb_url?: string | null
}
/** Optional collection-level campaign film, reels and stills (additive). */
export interface CollectionMediaItem {
  id: string
  kind: 'film' | 'reel' | 'still'
  title?: string | null
  url: string
  poster_url?: string | null
  download_url?: string | null
  duration_seconds?: number | null
  width?: number | null
  height?: number | null
  articles?: CollectionMediaArticle[]
}
export interface CollectionMediaResponse {
  items: CollectionMediaItem[]
}
/** Reusable self-signup join link metadata (`GET /admin/api/join/{token}`). */
export interface JoinLinkInfo {
  portal_name?: string | null
  expires_at?: string | null
}
export type PortalProductSummary = Omit<S['PortalProductSummary'], 'colors'> & { colors: (S['PortalProductSummary']['colors'][number] & WithHex)[] }
export type FacetValue = S['FacetValue'] & WithHex & WithCollectionShowcase
export type Facets = { [K in keyof S['Facets']]: FacetValue[] }
/** `product_ids`: articles (`{id}`, every colour) and single colours (`{id}::{colour code}`, additive; src/lib/selection.ts). */
export type Selection = S['Selection']
export type DownloadJob = S['DownloadJob']
/**
 * `article_ids` (additive): the ordered colours (style + colour) of the products, so a zip of an
 * order holds only those colours. A node that does not know them downloads the whole products.
 */
export type DownloadJobInput = S['DownloadJobInput'] & { article_ids?: string[] }
/**
 * `POST /admin/api/portal/order-lookup` (additive to spec 0.3.1): an order as pasted text
 * (`{ text }`) or as a file (multipart `file`: PDF, Excel or CSV), sorted into what can be
 * downloaded now, what the brand knows but has no photos of yet, and what it does not know.
 * Nodes without it answer 404; the UI then uses `gtin-lookup`.
 */
export interface OrderLookupReady {
  product_id: string
  /** The ordered colour (style + colour), sent back as `article_ids` of a download job. */
  article_id?: string | null
  style_number: string
  name?: LocalizedText | null
  color_code?: string | null
  color_name?: string | LocalizedText | null
  thumb_url?: string | null
  image_count?: number | null
  /** The codes of the order that point here. */
  inputs?: string[]
}
export interface OrderLookupComingSoon {
  input: string
  style_number?: string | null
  name?: LocalizedText | null
  color_name?: string | LocalizedText | null
  /** The drop or collection the photos come with. */
  collection?: string | null
}
export interface OrderLookupResult {
  ready: OrderLookupReady[]
  coming_soon: OrderLookupComingSoon[]
  unknown: { input: string }[]
  /** Files a download of `ready` holds: a photo on two articles counts once. */
  total_images?: number | null
  /** The article data a download holds, when the node says so; without it a CSV. */
  data_formats?: ('csv' | 'xlsx')[] | null
}
export type GtinLookupResult = S['GtinLookupResult']
export type Brand = S['Brand']
export type Product = S['Product']
export type Variant = S['Variant'] & { color: Color }
export type Asset = S['Asset']
export type Color = S['Color'] & WithHex

/** A product as the protocol returns it: variants and assets embedded. */
export type ProductDetail = Product & { variants: Variant[]; assets: Asset[] }

/** Page of a cursor list. */
export interface Page<T> {
  items: T[]
  next_cursor?: string | null
  total?: number
}

/** Drops the `[key: string]: unknown` index signature that x-extension patternProperties add. */
export type Known<T> = { [K in keyof T as string extends K ? never : number extends K ? never : K]: T[K] }

type DeepPartial<T> = T extends (infer U)[] ? U[] : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> | null } : T
/** JSON merge patch of the writable settings. */
export type SettingsPatch = DeepPartial<Settings>

/** Stored write models inside IngestRecord.data (the generated type is an open object). */
export type ProductData = ProductInput
export type VariantData = VariantInput
export type AssetData = Omit<Known<AssetInput>, 'files' | 'rights' | 'provenance'> & {
  rights?: Partial<Known<NonNullable<AssetInput['rights']>>> | null
  provenance?: Partial<Known<NonNullable<AssetInput['provenance']>>> | null
  files?: Partial<Record<RenditionName, { sha256: string; width?: number | null; height?: number | null }>> | null
}
export type BrandData = BrandInput

export interface BlobRef {
  sha256: string
  width: number
  height: number
}

export interface ManifestEntry {
  file: string
  sha256: string
  width?: number
  height?: number
  renditions?: Partial<Record<'web' | 'square' | 'thumb', BlobRef>>
}

export type PortalFilter = {
  q?: string
  brand_id?: string[]
  item_type?: string[]
  color?: string[]
  season?: string[]
  collection?: string[]
  target_group?: string[]
  /** Material qualifier codes (spec 0.3): any fibre of any part has any of them. */
  qualifier?: string[]
  updated_since?: string
}
