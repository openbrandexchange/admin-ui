// Images and colour swatches that never jump: an image fades in once it has loaded (its frame
// keeps the room), a broken image gives way to a placeholder, a skeleton holds the place of
// content that is still on its way.
import { useState, type ImgHTMLAttributes, type ReactNode } from 'react'
import { cx } from './controls'

/**
 * An <img> that is invisible until it has loaded and then fades in. When `src` changes the
 * browser keeps the previous picture until the next one is ready, so a swap never blanks.
 * A failed image renders `fallback` instead of the browser's broken-image mark.
 */
export function FadeImg({ className, fallback = null, alt = '', onLoad, onError, ...img }: ImgHTMLAttributes<HTMLImageElement> & { fallback?: ReactNode }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')
  const [seen, setSeen] = useState(img.src)
  if (seen !== img.src) {
    setSeen(img.src)
    if (state === 'failed') setState('loading')
  }
  if (state === 'failed' || !img.src) return <>{fallback}</>
  return (
    <img
      {...img}
      ref={(el) => {
        if (state === 'loading' && el?.complete && el.naturalWidth > 0) setState('loaded')
      }}
      alt={alt}
      data-loaded={state === 'loaded'}
      className={cx('img-fade', className)}
      onLoad={(e) => {
        setState('loaded')
        onLoad?.(e)
      }}
      onError={(e) => {
        setState('failed')
        onError?.(e)
      }}
    />
  )
}

const SWATCH_SIZE = { xs: 'size-3.5', sm: 'size-4', md: 'size-4.5', lg: 'size-7' } as const

/**
 * A round swatch in the brand's own colour. The inset ring keeps white and cream visible on a
 * light page (and black on a dark one).
 */
export function Swatch({ hex, size = 'sm', onDark = false, className }: { hex: string; size?: keyof typeof SWATCH_SIZE; /** On a dark fill (a chosen pill): a light ring. */ onDark?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-swatch={hex}
      className={cx('block shrink-0 rounded-full ring-1 ring-inset', onDark ? 'ring-white/40' : 'ring-black/15 scheme-dark:ring-white/25', SWATCH_SIZE[size], className)}
      style={{ backgroundColor: hex }}
    />
  )
}

/** A quiet block in the place of content that is loading. Decorative: say "loading" once per region, not per block. */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx('block animate-pulse rounded-md bg-stone-200/70', className)} />
}
