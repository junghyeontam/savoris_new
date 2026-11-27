import { useEffect, useRef } from 'react'

/** Animate editorial text once as it enters the viewport; content stays readable without JS support. */
export function useScrollReveal(pageKey: string) {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = root.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (motion.matches) return

    const items: HTMLElement[] = []
    const show = (item: HTMLElement) => {
      item.classList.add('sv-reveal--visible')
      observer.unobserve(item)
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target as HTMLElement)
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' })

    const groups = element.querySelectorAll<HTMLElement>(
      '.sv-story-copy, .sv-section-heading, .sv-dish, .sv-gathering > div:last-child, .sv-branch-row, .sv-contact, .sv-menu-dishes article > div, .sv-menu-note',
    )
    for (const group of groups) {
      let order = 0
      const text = group.querySelectorAll<HTMLElement>('.sv-eyebrow, h2, h3, p, .sv-text-link, .sv-button, .sv-branch-discover')
      for (const node of text) {
        const lines = node.matches('h2') && node.children.length && [...node.children].every(child => child.tagName === 'SPAN')
          ? [...node.children] as HTMLElement[] : [node]
        for (const line of lines) {
          if (line !== node) line.classList.add('sv-reveal-line')
          line.style.setProperty('--sv-reveal-delay', `${Math.min(order++, 4) * 100}ms`)
          line.classList.add('sv-reveal')
          items.push(line)
          // Keep text already on screen visible on mount or when restoring a scrolled page.
          if (line.getBoundingClientRect().top < window.innerHeight * 0.92) show(line)
          else observer.observe(line)
        }
      }
    }

    const revealFocused = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement)) return
      const item = event.target.closest<HTMLElement>('.sv-reveal')
      if (item) show(item)
    }
    const reduceMotion = () => { if (motion.matches) items.forEach(show) }
    element.addEventListener('focusin', revealFocused)
    motion.addEventListener('change', reduceMotion)
    return () => {
      observer.disconnect()
      element.removeEventListener('focusin', revealFocused)
      motion.removeEventListener('change', reduceMotion)
      for (const item of items) {
        item.classList.remove('sv-reveal', 'sv-reveal--visible', 'sv-reveal-line')
        item.style.removeProperty('--sv-reveal-delay')
      }
    }
  }, [pageKey])

  return root
}
