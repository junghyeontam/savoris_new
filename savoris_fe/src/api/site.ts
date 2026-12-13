import { useEffect, useState } from 'react'
import { get } from './client'
import { websiteBranches, type WebsiteBranch } from '../content/website'

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1'
export function isCloudinaryImageUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' &&
      (url.hostname === 'cloudinary.com' || url.hostname.endsWith('.cloudinary.com')) &&
      /\/image\/upload\//.test(url.pathname)
  } catch {
    return false
  }
}

export const mediaUrl = (url?: string) => {
  if (!url) return ''
  return url.startsWith('/api/v1/') ? `${API_BASE}${url.slice('/api/v1'.length)}` : url
}

const PLACEHOLDER_RE = /^chưa\s*cập\s*nhật$/i
const GENERIC_BRANCH_NAME_RE = /^chi\s*nh[aá]nh\s*(?:số\s*)?(?:cn)?\s*0*(\d+)$/i

function isPlaceholder(value?: string | null): boolean {
  return !value || !value.trim() || PLACEHOLDER_RE.test(value.trim())
}

function findEditorialBranch(code?: string | null, name?: string | null) {
  const normalizedCode = code?.trim().toUpperCase()
  if (normalizedCode) {
    const byCode = websiteBranches.find((b) => b.code.toUpperCase() === normalizedCode)
    if (byCode) return byCode
  }
  const match = name?.trim().match(GENERIC_BRANCH_NAME_RE)
  if (match) {
    const inferredCode = `CN${match[1].padStart(2, '0')}`
    return websiteBranches.find((b) => b.code.toUpperCase() === inferredCode)
  }
  return undefined
}

function formatBranchCity(city?: string) {
  const value = city?.trim() ?? ''
  if (!value || PLACEHOLDER_RE.test(value)) return ''
  return /^(ha\s*noi|hanoi)$/i.test(value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? 'Hà Nội' : value
}

export function formatBranchAddress(address?: string, city?: string) {
  const parts = (address ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !PLACEHOLDER_RE.test(part))
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('vi').replace(/\s+/g, ' ')
  if (parts.length && ['ha noi', 'hanoi'].includes(normalize(parts[parts.length - 1]))) parts.pop()
  const cleanAddress = parts.join(', ')
  const cleanCity = formatBranchCity(city)
  if (!cleanAddress) return cleanCity
  if (!cleanCity || normalize(cleanAddress).includes(normalize(cleanCity))) return cleanAddress
  return `${cleanAddress}, ${cleanCity}`
}

export function resolvePublicBranch<
  T extends { code?: string; name?: string; slug?: string; address?: string; city?: string },
>(branch: T): T {
  const content = findEditorialBranch(branch.code, branch.name)
  const genericName = isPlaceholder(branch.name) || GENERIC_BRANCH_NAME_RE.test(branch.name!.trim())
  const placeholderAddr = isPlaceholder(branch.address)
  const placeholderCity = isPlaceholder(branch.city)

  const name = genericName
    ? (content?.name ?? (isPlaceholder(branch.name) ? '' : branch.name))
    : branch.name
  const slug = !branch.slug || !branch.slug.trim() ? (content?.slug ?? branch.slug) : branch.slug
  const address = placeholderAddr ? (content?.address ?? undefined) : branch.address
  const city = placeholderAddr
    ? (placeholderCity ? (content?.city ?? undefined) : branch.city)
    : (branch.city != null && PLACEHOLDER_RE.test(branch.city.trim())
        ? (content?.city ?? undefined)
        : branch.city)

  return { ...branch, name, slug, address, city }
}

export function resolvePublicBranches<
  T extends { code?: string; name?: string; slug?: string; address?: string; city?: string },
>(rows: T[]): T[] {
  return rows.map(resolvePublicBranch)
}

export function publicBranchDisplayName(name?: string | null, code?: string | null): string {
  if (isPlaceholder(name) || GENERIC_BRANCH_NAME_RE.test(name!.trim())) {
    const content = findEditorialBranch(code, name)
    if (content) return `${content.code} · ${content.name}`
    return isPlaceholder(name) ? '' : (name?.trim() ?? '')
  }
  return name!.trim()
}

// Branches as guests see them (booking, takeaway)────────────────────────────
export interface PublicBranch {
  id: number
  code: string
  name: string
  slug: string
  address?: string
  city?: string
  phone?: string
  email?: string
  lat?: number
  lng?: number
  latitude?: number
  longitude?: number
  google_maps_embed?: string
  hours?: { days: string; time: string }[]
  onlineBookingEnabled?: boolean
  reservationSlotMinutes?: number
  acceptingTakeaway?: boolean
  openNow?: boolean
  estimatedWaitMinutes?: number
  imageUrl?: string
}
export const branchLabel = (branch?: Partial<Pick<PublicBranch, 'code' | 'name'>> | null) => {
  if (!branch) return ''
  if (branch.code && branch.name) return `${branch.code} · ${branch.name}`
  return branch.name ?? branch.code ?? ''
}
export async function getBranches() {
  const rows = await get<PublicBranch[]>('/public/branches')
  return resolvePublicBranches(Array.isArray(rows) ? rows : [])
}

export function slugifyBranchName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function toWebsiteBranch(pb: PublicBranch, index = 0): WebsiteBranch {
  const resolved = resolvePublicBranch(pb)
  const editorial = findEditorialBranch(resolved.code, resolved.name)
  const code = (resolved.code || `CN${resolved.id}`).trim().toUpperCase()
  const name = (resolved.name || code).trim()
  const slug = (resolved.slug?.trim() || editorial?.slug || code).toLowerCase()
  const addrText = formatBranchAddress(resolved.address, resolved.city)
  const city = (formatBranchCity(resolved.city) || editorial?.city || 'Việt Nam').trim()
  const aliasSet = new Set<string>(
    [
      slug,
      code.toLowerCase(),
      slugifyBranchName(code),
      slugifyBranchName(name),
      ...(editorial?.aliases ?? []),
    ].filter(Boolean),
  )

  return {
    code,
    slug,
    name,
    address: resolved.address?.trim() || editorial?.address || addrText || name,
    city,
    image: resolved.imageUrl || editorial?.image || websiteBranches[index % websiteBranches.length].image,
    description: editorial?.description
      ?? `Một điểm hẹn của Savoris tại ${addrText || name}. Không gian ấm cúng, hương vị Việt đương đại.`,
    aliases: Array.from(aliasSet),
  }
}

export function matchWebsiteBranch(branches: WebsiteBranch[], slug: string): WebsiteBranch | undefined {
  const rawKey = slug.trim().toLowerCase()
  if (!rawKey) return undefined
  const compact = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '')
  const compactKey = compact(rawKey)
  return branches.find(
    (b) =>
      b.slug.toLowerCase() === rawKey ||
      b.code.toLowerCase() === rawKey ||
      b.aliases.some((a) => a.toLowerCase() === rawKey) ||
      compact(b.slug) === compactKey ||
      compact(b.code) === compactKey ||
      b.aliases.some((a) => compact(a) === compactKey),
  )
}

const BRANCH_CACHE_TTL_MS = 15_000
const BRANCH_VERSION_KEY = 'savoris.branches.version'
let cachedWebsiteBranches: WebsiteBranch[] | null = null
let cachedAt = 0
let inflightBranches: Promise<WebsiteBranch[]> | null = null

export function invalidatePublicBranchesCache() {
  cachedWebsiteBranches = null
  cachedAt = 0
  inflightBranches = null
  try {
    localStorage.setItem(BRANCH_VERSION_KEY, String(Date.now()))
  } catch {
    // Ignore storage access failures in private/test environments
  }
}

function fetchLiveWebsiteBranches(): Promise<WebsiteBranch[]> {
  const now = Date.now()
  if (cachedWebsiteBranches && now - cachedAt < BRANCH_CACHE_TTL_MS) {
    return Promise.resolve(cachedWebsiteBranches)
  }
  if (!inflightBranches) {
    inflightBranches = getBranches()
      .then((rows) => {
        const mapped = rows.length > 0 ? rows.map((pb, idx) => toWebsiteBranch(pb, idx)) : websiteBranches
        cachedWebsiteBranches = mapped
        cachedAt = Date.now()
        return mapped
      })
      .finally(() => {
        inflightBranches = null
      })
  }
  return inflightBranches
}

export function usePublicWebsiteBranches(): { branches: WebsiteBranch[]; loaded: boolean } {
  const hasValidCache = Boolean(cachedWebsiteBranches && Date.now() - cachedAt < BRANCH_CACHE_TTL_MS)
  const [branches, setBranches] = useState<WebsiteBranch[]>(() => cachedWebsiteBranches ?? websiteBranches)
  const [loaded, setLoaded] = useState<boolean>(hasValidCache)

  useEffect(() => {
    let active = true
    const sync = () => {
      fetchLiveWebsiteBranches()
        .then((list) => {
          if (active) {
            setBranches(list)
            setLoaded(true)
          }
        })
        .catch(() => {
          if (active) setLoaded(true)
        })
    }
    sync()
    const onStorage = (e: StorageEvent) => {
      if (e.key !== BRANCH_VERSION_KEY) return
      cachedWebsiteBranches = null
      cachedAt = 0
      inflightBranches = null
      sync()
    }
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - cachedAt >= BRANCH_CACHE_TTL_MS || !cachedWebsiteBranches) {
        sync()
      }
    }
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return { branches, loaded }
}
