// The last takeaway this phone ordered, so the home page can link back to its tracking page.
// Forgotten after a few hours: the next guest on a shared phone or the next visit starts clean.
const TTL = 4 * 60 * 60 * 1000
const TAKEAWAY_KEY = 'savoris.takeaway'
const LEGACY_TAKEAWAY_KEY = 'dinechain.takeaway'

export interface TakeawayRef { token: string; code: string; branchName: string; at: number }

export function rememberTakeaway(ref: Omit<TakeawayRef, 'at'>) {
  try {
    localStorage.setItem(TAKEAWAY_KEY, JSON.stringify({ ...ref, at: Date.now() }))
  } catch {
    // storage blocked: the tracking link still works while the page is open
  }
}

export function lastTakeaway(): TakeawayRef | null {
  try {
    const ref = JSON.parse(localStorage.getItem(TAKEAWAY_KEY) ?? localStorage.getItem(LEGACY_TAKEAWAY_KEY) ?? 'null') as TakeawayRef | null
    if (ref && !localStorage.getItem(TAKEAWAY_KEY)) localStorage.setItem(TAKEAWAY_KEY, JSON.stringify(ref))
    if (ref) localStorage.removeItem(LEGACY_TAKEAWAY_KEY)
    return ref && Date.now() - ref.at < TTL ? ref : null
  } catch {
    return null
  }
}
