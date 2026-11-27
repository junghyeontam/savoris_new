import { get } from './client'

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

function formatBranchCity(city?: string) {
  const value = city?.trim() ?? ''
  return /^(ha\s*noi|hanoi)$/i.test(value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) ? 'Hà Nội' : value
}

export function formatBranchAddress(address?: string, city?: string) {
  const parts = (address ?? '').split(',').map(part => part.trim()).filter(Boolean)
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('vi').replace(/\s+/g, ' ')
  if (parts.length && ['ha noi', 'hanoi'].includes(normalize(parts[parts.length - 1]))) parts.pop()
  const cleanAddress = parts.join(', ')
  const cleanCity = formatBranchCity(city)
  if (!cleanAddress) return cleanCity
  if (!cleanCity || normalize(cleanAddress).includes(normalize(cleanCity))) return cleanAddress
  return `${cleanAddress}, ${cleanCity}`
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
export async function getBranches() { const rows = await get<PublicBranch[]>('/public/branches'); return Array.isArray(rows) ? rows : [] }
