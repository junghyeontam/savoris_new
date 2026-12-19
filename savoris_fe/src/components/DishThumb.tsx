import { useState } from 'react'
import { mediaUrl } from '../api/site'

// The picture beside every dish name; a dish without a photo (or with a broken link) shows its initial on sand
export function DishThumb({ src, name, size = 'md' }: { src?: string | null; name?: string; size?: 'sm' | 'md' | 'lg' }) {
  const resolved = mediaUrl(src ?? undefined)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (resolved && failedSrc !== resolved) {
    return <img className={`dish-thumb dish-thumb-${size}`} src={resolved} alt="" loading="lazy" onError={() => setFailedSrc(resolved)} />
  }
  return <span className={`dish-thumb dish-thumb-${size} dish-thumb-empty`} aria-hidden="true">{name?.trim().charAt(0)}</span>
}
