import type { ComponentProps } from 'react'
import type { Asset } from '../../api/types'
import { cx } from '../../ui/controls'
import { FadeImg } from '../../ui/media'

/** Fill the frame from the top for photography. Keep every edge of cutouts and charts
 * visible in the viewer. Catalogue tiles leave those and unclassified images to the theme. */
export function productImageClass(asset: Asset | undefined, size: 'tile' | 'thumb' | 'main') {
  const whole = asset && ['packshot', 'ghost', 'flatlay', 'size_chart'].includes(asset.role)
  return cx(
    'product-img size-full',
    asset && !whole && 'object-cover object-top',
    whole && size === 'thumb' && 'object-contain p-1',
    whole && size === 'main' && 'object-contain p-3',
  )
}

/** A fresh pair per photo prevents the previous web image from hiding the new thumbnail. */
export function ProductImage({ asset, className, fetchPriority = 'high', loading, ...props }: ComponentProps<typeof FadeImg> & { asset: Asset }) {
  const { thumb, web } = asset.renditions
  const fit = cx('absolute inset-0', productImageClass(asset, 'main'), className)
  return (
    <>
      {thumb.url !== web.url && <FadeImg key={thumb.url} src={thumb.url} alt="" loading={loading} className={fit} style={props.style} draggable={false} />}
      <FadeImg key={web.url} {...props} src={web.url} loading={loading} fetchPriority={fetchPriority} className={fit} />
    </>
  )
}
