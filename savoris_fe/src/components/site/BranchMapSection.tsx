import { ExternalLink, Loader2, LocateFixed, Navigation } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { WebsiteBranch } from '../../content/website'

interface Coords {
  lat: number
  lng: number
}

const KNOWN_BRANCH_COORDS: Record<string, Coords> = {
  CN01: { lat: 21.0285, lng: 105.8542 }, // Hoàn Kiếm
  CN02: { lat: 21.0362, lng: 105.7906 }, // Cầu Giấy
  CN03: { lat: 21.0718, lng: 105.8236 }, // Tây Hồ
  CN04: { lat: 21.0455, lng: 105.8937 }, // Long Biên
}

function getBranchCoords(branch: WebsiteBranch): Coords {
  const byCode = KNOWN_BRANCH_COORDS[branch.code.toUpperCase()]
  if (byCode) return byCode
  const name = branch.name.toLowerCase()
  if (name.includes('hoàn kiếm') || name.includes('hoan kiem')) return KNOWN_BRANCH_COORDS.CN01
  if (name.includes('cầu giấy') || name.includes('cau giay')) return KNOWN_BRANCH_COORDS.CN02
  if (name.includes('tây hồ') || name.includes('tay ho')) return KNOWN_BRANCH_COORDS.CN03
  if (name.includes('long biên') || name.includes('long bien')) return KNOWN_BRANCH_COORDS.CN04
  return { lat: 21.0285, lng: 105.8542 }
}

/** Haversine distance in km, adjusted slightly for urban road distance */
function distanceKm(a: Coords, b: Coords): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng
  const straight = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
  return straight * 1.22
}

function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`
  return `${km.toFixed(1).replace('.', ',')} km`
}

function estimateMinutes(km: number): number {
  return Math.max(3, Math.round((km / 24) * 60))
}

interface BranchMapSectionProps {
  branches: WebsiteBranch[]
  hanoiFour: boolean
  onSelectBranch?: (branch: WebsiteBranch) => void
}

export function BranchMapSection({ branches, hanoiFour, onSelectBranch }: BranchMapSectionProps) {
  const [selectedCode, setSelectedCode] = useState<string>('')
  const [userCoords, setUserCoords] = useState<Coords | null>(null)
  const [locating, setLocating] = useState(false)
  const [geoError, setGeoError] = useState('')

  const branchMetrics = useMemo(() => {
    const items = branches.map((b) => {
      const coords = getBranchCoords(b)
      const km = userCoords ? distanceKm(userCoords, coords) : null
      return { branch: b, coords, km }
    })
    if (userCoords) {
      items.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity))
    }
    const nearestCode = userCoords && items.length > 0 ? items[0].branch.code : null
    return { items, nearestCode }
  }, [branches, userCoords])

  const activeItem = useMemo(() => {
    const targetCode = selectedCode || branchMetrics.nearestCode || branches[0]?.code
    return branchMetrics.items.find((x) => x.branch.code === targetCode) ?? branchMetrics.items[0] ?? null
  }, [branchMetrics, branches, selectedCode])

  const selectBranch = (branch: WebsiteBranch) => {
    setSelectedCode(branch.code)
    onSelectBranch?.(branch)
  }

  const handleUseCurrentLocation = () => {
    setGeoError('')
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('Trình duyệt không hỗ trợ định vị vị trí hiện tại.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setUserCoords(coords)
        setSelectedCode('')
        if (branches.length > 0) {
          const nearest = [...branches].sort(
            (a, b) => distanceKm(coords, getBranchCoords(a)) - distanceKm(coords, getBranchCoords(b)),
          )[0]
          if (nearest) onSelectBranch?.(nearest)
        }
        setLocating(false)
      },
      (err) => {
        setLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('Bạn chưa cấp quyền vị trí cho trình duyệt.')
        } else {
          setGeoError('Không lấy được vị trí hiện tại. Vui lòng thử lại.')
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }

  const mapEmbedUrl = activeItem
    ? `https://maps.google.com/maps?q=${activeItem.coords.lat},${activeItem.coords.lng}&z=15&output=embed&hl=vi`
    : 'https://maps.google.com/maps?q=21.0285,105.8542&z=13&output=embed&hl=vi'

  const directionsUrl = activeItem
    ? userCoords
      ? `https://www.google.com/maps/dir/?api=1&origin=${userCoords.lat},${userCoords.lng}&destination=${activeItem.coords.lat},${activeItem.coords.lng}&travelmode=driving`
      : `https://www.google.com/maps/search/?api=1&query=${activeItem.coords.lat},${activeItem.coords.lng}`
    : 'https://www.google.com/maps'

  return (
    <section className="sv-branches sv-container" id="chi-nhanh">
      <div className="sv-section-heading">
        <div>
          <span className="sv-eyebrow">HẸN GẶP BẠN TẠI</span>
          <h2>
            {hanoiFour ? (
              <>Một Hà Nội.<br /><em>Bốn điểm hẹn.</em></>
            ) : (
              <>Hệ thống Savoris.<br /><em>{branches.length} điểm hẹn.</em></>
            )}
          </h2>
        </div>
        <p>
          Tìm một góc Savoris gần bạn.<br />
          Mỗi cuộc gặp, một câu chuyện riêng.
        </p>
      </div>

      {/* Location button */}
      <div className="sv-locator-bar">
        <button
          type="button"
          className="sv-locator-gps"
          onClick={handleUseCurrentLocation}
          disabled={locating}
        >
          {locating ? <Loader2 size={15} className="sv-spin" /> : <LocateFixed size={15} />}
          <span>{locating ? 'Đang định vị…' : 'Vị trí hiện tại của tôi'}</span>
        </button>
      </div>

      {geoError && <p className="sv-locator-error">{geoError}</p>}

      {/* Split layout: Branch list + Google Maps Minimap */}
      <div className="sv-branches-layout">
        <div className="sv-branch-list">
          {branchMetrics.items.map(({ branch: item, km }) => {
            const isSelected = activeItem?.branch.code === item.code
            const isNearest = branchMetrics.nearestCode === item.code
            return (
              <div
                key={item.code}
                className={`sv-branch-row${isSelected ? ' is-selected' : ''}`}
                onMouseEnter={() => selectBranch(item)}
                onClick={() => selectBranch(item)}
              >
                <div className="sv-branch-meta">
                  <span className="sv-branch-city">{item.city}</span>
                  <h3>{item.name}</h3>
                  <span className="sv-branch-addr">{item.address || item.city}</span>
                </div>

                <div className="sv-branch-mid">
                  <span className="sv-branch-code">{item.code}</span>
                  {km !== null && (
                    <span className={`sv-branch-dist${isNearest ? ' is-nearest' : ''}`}>
                      <Navigation size={11} />
                      {formatDistance(km)}
                      {isNearest ? ' · Gần nhất' : ` · ~${estimateMinutes(km)} phút`}
                    </span>
                  )}
                </div>

                <div className="sv-branch-actions">
                  <Link
                    className="sv-branch-discover"
                    to={`/chi-nhanh/${item.slug}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    Khám phá chi nhánh
                  </Link>
                </div>
              </div>
            )
          })}
        </div>

        {/* Google Maps Minimap */}
        <aside className="sv-minimap-card" aria-label="Bản đồ các chi nhánh Savoris">
          {activeItem && (
            <div className="sv-minimap-head">
              <div>
                <span className="sv-minimap-code">{activeItem.branch.code}</span>
                <strong>Savoris {activeItem.branch.name}</strong>
                <small>{activeItem.branch.address || activeItem.branch.city}</small>
              </div>
              <div className="sv-minimap-right">
                {activeItem.km !== null && (
                  <span className="sv-minimap-distance">
                    {formatDistance(activeItem.km)} · ~{estimateMinutes(activeItem.km)} phút
                  </span>
                )}
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sv-minimap-link"
                >
                  {userCoords ? 'Chỉ đường' : 'Mở Google Maps'} <ExternalLink size={12} />
                </a>
              </div>
            </div>
          )}

          <div className="sv-minimap-frame-wrap">
            <iframe
              key={mapEmbedUrl}
              src={mapEmbedUrl}
              title={activeItem ? `Bản đồ Savoris ${activeItem.branch.name}` : 'Bản đồ Savoris'}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
        </aside>
      </div>
    </section>
  )
}
