import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/** Frame the heading and first image together, excluding decorative section padding. */
export function scrollToWebsiteSection(hash: string, behavior: ScrollBehavior) {
  let id: string
  try { id = decodeURIComponent(hash.slice(1)) } catch { return }
  const section = document.getElementById(id)
  if (!section) return
  if (id === 'sv-main') { window.scrollTo({ top: 0, behavior }); return }

  let first: Element = section
  let last: Element = section
  if (id === 'cau-chuyen') {
    first = section.querySelector('.sv-story-copy') ?? section
    last = section.querySelector('.sv-story-image') ?? section
  } else {
    first = section.querySelector('.sv-section-heading, .sv-eyebrow') ?? section
    last = section.querySelector('.sv-dish > div, .sv-gallery-photo, .sv-branch-list') ?? section.lastElementChild ?? section
  }
  const start = Math.min(first.getBoundingClientRect().top, last.getBoundingClientRect().top) + window.scrollY
  const end = Math.max(first.getBoundingClientRect().bottom, last.getBoundingClientRect().bottom) + window.scrollY
  const site = section.closest('.sv-site') ?? section
  const headerHeight = parseFloat(getComputedStyle(site).getPropertyValue('--sv-anchor-header')) || 82
  const gap = window.innerWidth <= 760 ? 16 : 24
  const available = window.innerHeight - headerHeight - gap * 2
  // Long mobile sections start below the header; shorter previews sit in the centre.
  const spare = Math.max(0, available - (end - start)) / 2
  const top = start - headerHeight - gap - spare
  window.scrollTo({ top: Math.max(0, top), behavior })
}

export function useSectionNavigation() {
  const { pathname, hash, key } = useLocation()
  useEffect(() => {
    let cancelled = false
    let frame = 0
    const position = () => {
      if (cancelled) return
      frame = requestAnimationFrame(() => {
        const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
        if (hash) scrollToWebsiteSection(hash, behavior)
        else window.scrollTo({ top: 0, behavior: 'instant' })
      })
    }
    // Font metrics can change heading heights on a direct link or a cold load.
    if (document.fonts?.status === 'loading') void document.fonts.ready.then(position)
    else position()
    return () => { cancelled = true; cancelAnimationFrame(frame) }
  }, [pathname, hash, key])
}
