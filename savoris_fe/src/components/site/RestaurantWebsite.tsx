import { ChevronDown, ChevronLeft, ChevronRight, Menu, ShoppingBag, User, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getCustomerSession, onCustomerSessionChange, type CustomerSession } from '../../api/customer-client'
import { usePublicWebsiteBranches } from '../../api/site'
import { websiteContent, type WebsiteBranch } from '../../content/website'
import { applySeo } from '../../lib/seo'
import { useGuestHistory } from '../../lib/guest-history'
import { cartTotals, useTakeawayCart } from '../../lib/takeaway-cart'
import { BranchMapSection } from './BranchMapSection'
import { SiteMenuShowcase } from './SiteMenuShowcase'
import { useScrollReveal } from './useScrollReveal'
import { scrollToWebsiteSection, useSectionNavigation } from './useSectionNavigation'
import './restaurant-website.css'

type WebsiteProps = { branch?: WebsiteBranch }

export function WebsiteHeader({ branch }: WebsiteProps) {
  const [scrolled, setScrolled] = useState(false)
  const [customerSession, setCustomerSession] = useState<CustomerSession | null>(getCustomerSession)
  const guestHistory = useGuestHistory()
  const { branches: liveBranches } = usePublicWebsiteBranches()
  const cart = useTakeawayCart()
  const cartCount = cartTotals(cart).totalCount
  const menu = useRef<HTMLDialogElement>(null)
  const venuesRef = useRef<HTMLDetailsElement>(null)
  const location = useLocation()
  const base = branch ? `/chi-nhanh/${branch.slug}` : '/'
  const booking = branch ? `/dat-ban?chi-nhanh=${branch.slug}` : '/dat-ban'
  const takeawayLink = cart.branch?.slug ? `/mang-ve/${cart.branch.slug}` : branch ? `/mang-ve/${branch.slug}` : '/mang-ve'

  useEffect(() => onCustomerSessionChange(setCustomerSession), [])

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 30)
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  useEffect(() => {
    menu.current?.close?.()
    venuesRef.current?.removeAttribute('open')
  }, [location.pathname, location.hash])

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (venuesRef.current?.open && !venuesRef.current.contains(e.target as Node)) {
        venuesRef.current.removeAttribute('open')
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && venuesRef.current?.open) {
        venuesRef.current.removeAttribute('open')
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const scrollTo = (hash: string) => (e: React.MouseEvent) => {
    if (location.pathname === base || (base === '/' && (location.pathname === '' || location.pathname === '/'))) {
      e.preventDefault()
      scrollToWebsiteSection(hash, 'smooth')
      window.history.pushState(null, '', `${base}${hash}`)
    }
  }

  return <>
    <a className="sv-skip" href="#sv-main">Đến nội dung chính</a>
    <header className={`sv-header${scrolled ? ' sv-header--solid' : ''}`}>
      <Link to="/" className="sv-wordmark" aria-label="Savoris — Trang chủ">SAVORIS<span>VIETNAMESE CUISINE</span></Link>
      <nav className="sv-desktop-nav" aria-label="Điều hướng chính">
        <Link to={`${base}#cau-chuyen`} onClick={scrollTo('#cau-chuyen')}>Câu chuyện</Link>
        {branch && <Link to={`${base}#thuc-don`} onClick={scrollTo('#thuc-don')}>Thực đơn</Link>}
        <Link to={`${base}#thu-vien`} onClick={scrollTo('#thu-vien')}>Thư viện</Link>
        <details ref={venuesRef} className="sv-venues"><summary>{branch ? branch.name : 'Chi nhánh'} <ChevronDown size={13}/></summary><div>{liveBranches.map(item => <Link key={item.code} to={`/chi-nhanh/${item.slug}`} onClick={() => venuesRef.current?.removeAttribute('open')}>{item.name}<span>{item.city}</span></Link>)}</div></details>
      </nav>
      <div className="sv-header-actions">
        {cartCount > 0 && (
          <Link className="sv-cart-link" to={takeawayLink} aria-label={`Giỏ mang về (${cartCount} món)`}>
            <ShoppingBag size={14} />
            <span>{cartCount}</span>
          </Link>
        )}
        <Link
          className="sv-account-link"
          to={!customerSession && guestHistory.totalCount > 0 ? '/tai-khoan#lich-su-thiet-bi' : '/tai-khoan'}
          aria-label={!customerSession && guestHistory.totalCount > 0 ? `Tài khoản & Lịch sử (${guestHistory.totalCount})` : 'Tài khoản hội viên'}
        >
          <User size={15} />
          <span>{customerSession?.customer?.fullName?.split(' ').slice(-1)[0] || 'Tài khoản'}</span>
          {!customerSession && guestHistory.totalCount > 0 && (
            <em className="sv-history-badge">{guestHistory.totalCount}</em>
          )}
        </Link>
        <Link className="sv-button sv-button--small" to={booking}>Đặt bàn</Link>
        <button className="sv-menu-toggle" onClick={() => menu.current?.showModal()} aria-label="Mở menu"><Menu size={25}/></button>
      </div>
    </header>
    <dialog ref={menu} className="sv-menu-dialog" aria-label="Menu Savoris">
      <div className="sv-menu-top"><span className="sv-wordmark">SAVORIS</span><button onClick={() => menu.current?.close()} aria-label="Đóng menu"><X/></button></div>
      <nav aria-label="Điều hướng di động">{[
        ['Câu chuyện', `${base}#cau-chuyen`],
        ...(branch ? [['Thực đơn', `${base}#thuc-don`]] : []),
        ['Thư viện ảnh', `${base}#thu-vien`],
        ['Các chi nhánh', `${base}#chi-nhanh`],
        ['Tài khoản hội viên', '/tai-khoan'],
        ['Liên hệ', `${base}#lien-he`],
      ].map(([label, to]) => <Link key={label} to={to} onClick={(e) => {
        menu.current?.close()
        const hashIdx = to.indexOf('#')
        if (hashIdx >= 0 && (location.pathname === base || (base === '/' && (location.pathname === '' || location.pathname === '/')))) {
          e.preventDefault()
          const hash = to.slice(hashIdx)
          scrollToWebsiteSection(hash, 'smooth')
          window.history.pushState(null, '', to)
        }
      }}>{label}</Link>)}</nav>
      <Link className="sv-button" to={booking} onClick={() => menu.current?.close()}>Đặt bàn tại Savoris</Link><p>Ẩm thực Việt. Những cuộc gặp đáng nhớ.</p>
    </dialog>
  </>
}

export function WebsiteFooter({ branch }: WebsiteProps) {
  const { branches: liveBranches } = usePublicWebsiteBranches()
  const activeBranch = branch ?? liveBranches[0]
  const menuLink = activeBranch ? `/chi-nhanh/${activeBranch.slug}/thuc-don` : '/#chi-nhanh'
  const bookingLink = branch ? `/dat-ban?chi-nhanh=${branch.slug}` : '/dat-ban'
  const takeawayLink = activeBranch ? `/mang-ve/${activeBranch.slug}` : '/mang-ve'
  return <footer className="sv-footer"><div className="sv-footer-top"><Link to="/" className="sv-wordmark">SAVORIS<span>VIETNAMESE CUISINE</span></Link><p>Hương vị Việt.<br/>Tinh tế trong từng khoảnh khắc.</p><nav aria-label="Liên kết cuối trang"><Link to={bookingLink}>Đặt bàn</Link><Link to={menuLink}>Thực đơn</Link><Link to={takeawayLink}>Đặt món mang về</Link><Link to="/tai-khoan">Tài khoản hội viên</Link><Link to="/ho-tro">Chăm sóc khách hàng</Link></nav></div><div className="sv-footer-bottom"><span>© {new Date().getFullYear()} Savoris.</span><span>HÀ NỘI, VIỆT NAM</span><a href="#sv-main">Về đầu trang</a></div></footer>
}

function PhotoGallery() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [active, setActive] = useState(0)
  const photos = websiteContent.gallery
  const change = (direction: number) => setActive(index => (index + direction + photos.length) % photos.length)
  return <section className="sv-gallery sv-container" id="thu-vien">
    <div className="sv-section-heading"><div><span className="sv-eyebrow">QUA LĂNG KÍNH SAVORIS</span><h2>Những khoảnh khắc<br/><em>muốn giữ lại.</em></h2></div><p>Một góc bàn, một sắc hương.<br/>Một chút cảm hứng cho cuộc hẹn tiếp theo.</p></div>
    <div className="sv-gallery-grid">{photos.map((photo, index) => <button key={photo.src} className={`sv-gallery-photo sv-gallery-photo--${index + 1}`} aria-label={`Xem ảnh: ${photo.alt}`} onClick={() => { setActive(index); dialog.current?.showModal() }}><img src={photo.src} alt={photo.alt} loading="lazy" decoding="async"/><span>Xem ảnh</span></button>)}</div>
    <dialog ref={dialog} className="sv-lightbox" aria-label="Thư viện ảnh Savoris" onClick={event => { if (event.target === event.currentTarget) dialog.current?.close() }} onKeyDown={event => { if (event.key === 'ArrowLeft') change(-1); if (event.key === 'ArrowRight') change(1) }}>
      <button className="sv-lightbox-close" onClick={() => dialog.current?.close()} aria-label="Đóng ảnh"><X/></button><button className="sv-lightbox-prev" onClick={() => change(-1)} aria-label="Ảnh trước"><ChevronLeft/></button>
      <figure><img src={photos[active].src} alt={photos[active].alt}/><figcaption>{photos[active].alt}</figcaption></figure><button className="sv-lightbox-next" onClick={() => change(1)} aria-label="Ảnh tiếp theo"><ChevronRight/></button>
    </dialog>
  </section>
}

export function RestaurantWebsite({ branch }: WebsiteProps) {
  const { pathname } = useLocation()
  const { branches: liveBranches } = usePublicWebsiteBranches()
  const [selectedHomeBranch, setSelectedHomeBranch] = useState<WebsiteBranch | undefined>(undefined)
  const revealRoot = useScrollReveal(pathname)
  useSectionNavigation()
  const footerBranch = branch ?? selectedHomeBranch ?? liveBranches[0]
  const base = branch ? `/chi-nhanh/${branch.slug}` : '/'
  const booking = branch ? `/dat-ban?chi-nhanh=${branch.slug}` : '/dat-ban'
  const menu = branch ? `/chi-nhanh/${branch.slug}/thuc-don` : '/#chi-nhanh'
  const hanoiFour = liveBranches.length === 4 && liveBranches.every((b) => /hà nội|ha noi/i.test(b.city))

  const scrollTo = (hash: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    scrollToWebsiteSection(hash, 'smooth')
    window.history.pushState(null, '', `${base}${hash}`)
  }

  useEffect(() => {
    applySeo({ title: branch ? `Savoris ${branch.name} | Ẩm thực Việt đương đại` : 'Savoris | Hương vị Việt, dấu ấn đương đại', description: branch?.description ?? websiteContent.description, image: new URL(websiteContent.hero.src, window.location.origin).href, url: window.location.href })
  }, [branch, pathname])
  return <div className="sv-site" ref={revealRoot}>
    <WebsiteHeader branch={branch}/><main id="sv-main">
      <section className={`sv-hero${branch ? ' sv-hero--branch' : ''}`}>
        <img className="sv-hero-image" src={branch?.image ?? websiteContent.hero.src} alt={branch ? `Không gian và cảm hứng ẩm thực Savoris ${branch.name}` : websiteContent.hero.alt} fetchPriority="high" decoding="async"/><div className="sv-hero-shade"/>
        <div className="sv-hero-content">
          <p className="sv-hero-location">{branch ? (branch.city || 'Việt Nam').toUpperCase() : 'HÀ NỘI'} <span/> VIỆT NAM</p>
          <h1>{branch ? <><span>SAVORIS</span>{branch.name}</> : 'SAVORIS'}</h1>
          <p className="sv-hero-tagline">{branch ? 'Một điểm hẹn. Những hương vị thân quen.' : 'Hương vị Việt. Dấu ấn đương đại.'}</p>
          <p className="sv-hero-description">{branch?.description ?? 'Một cuộc hẹn với ẩm thực Việt, nơi những hương vị quen thuộc được kể bằng cảm hứng mới.'}</p>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link className="sv-button sv-button--light" to={booking}>Đặt bàn tại Savoris</Link>
            <Link className="sv-button sv-button--filled" to={`${base}#thuc-don`} onClick={scrollTo('#thuc-don')}>Khám phá ẩm thực</Link>
          </div>
        </div>
        <div className="sv-hero-bottom"><span>ẨM THỰC · KHÔNG GIAN · CẢM HỨNG</span><Link to={`${pathname}#cau-chuyen`} aria-label="Khám phá câu chuyện Savoris"><ChevronDown size={27}/></Link><span>{branch ? `${branch.code} / ${branch.name.toUpperCase()}` : `${liveBranches.length} ĐIỂM HẸN SAVORIS`}</span></div>
      </section>
      <div className="sv-story-list sv-container" id="cau-chuyen">{websiteContent.stories.map((story, index) => <section className={`sv-story${index % 2 ? ' sv-story--reverse' : ''}`} key={story.title}>
        <div className="sv-story-copy"><span className="sv-eyebrow">{story.label}</span><h2>{story.title.split('\n').map((line, lineIndex) => <span key={line}>{lineIndex > 0 && <br/>}{lineIndex ? <em>{line}</em> : line}</span>)}</h2><p>{story.body}</p><Link className="sv-text-link" to={story.link.startsWith('#') ? `${pathname}${story.link}` : booking}>{story.linkText}</Link></div><div className="sv-story-image"><img src={story.image} alt={story.alt} loading="lazy" decoding="async"/></div>
      </section>)}</div>
      <section className="sv-food sv-container" id="thuc-don"><div className="sv-section-heading"><div><span className="sv-eyebrow">CẢM HỨNG TỪ CĂN BẾP</span><h2>Vị ngon bắt đầu<br/>từ <em>điều giản dị.</em></h2></div>{branch && <Link className="sv-text-link" to={menu}>Khám phá thực đơn</Link>}</div><div className="sv-dish-grid">{websiteContent.dishes.map(dish => <Link to={branch ? menu : `${base}#chi-nhanh`} onClick={branch ? undefined : scrollTo('#chi-nhanh')} className="sv-dish" key={dish.name}><div><img src={dish.image} alt={dish.alt} loading="lazy" decoding="async"/></div><span className="sv-eyebrow">{dish.category}</span><h3>{dish.name}</h3><p>{dish.description}</p></Link>)}</div></section>
      <section className="sv-gathering" id="su-kien"><img src="/images/beef-steak-wine.webp" alt="Một bữa tối quây quần bên món ăn và ly rượu" loading="lazy" decoding="async"/><div className="sv-gathering-shade"/><div><span className="sv-eyebrow">NHỮNG CUỘC HẸN ĐÁNG NHỚ</span><h2>Cùng nhau,<br/><em>thêm một chút.</em></h2><p>Một lời chúc, một cuộc hội ngộ, hay chỉ là tối nay.<br/>Luôn có một lý do để ngồi lại bên nhau.</p><Link to={booking} className="sv-button sv-button--light">Lên lịch một cuộc hẹn</Link></div></section>
      <PhotoGallery/>
      <BranchMapSection branches={liveBranches} hanoiFour={hanoiFour} onSelectBranch={setSelectedHomeBranch} />
      <section className="sv-contact sv-container" id="lien-he"><span className="sv-eyebrow">BÀN ĐÃ SẴN SÀNG CHO CÂU CHUYỆN CỦA BẠN</span><h2>Hẹn bạn ở <em>Savoris.</em></h2><p>Chọn chi nhánh và thời gian phù hợp.<br/>Phần còn lại, hãy để bữa ăn dẫn lối.</p><div><Link className="sv-button sv-button--filled" to={booking}>Đặt bàn</Link><a className="sv-text-link" href="https://zalo.me/0376415814" target="_blank" rel="noopener noreferrer">Liên hệ với chúng tôi</a></div></section>
    </main><WebsiteFooter branch={footerBranch}/>
  </div>
}

export function WebsiteMenu({ branch }: WebsiteProps) {
  const revealRoot = useScrollReveal(branch?.slug ?? 'menu')
  useEffect(() => { window.scrollTo(0, 0); applySeo({ title: `Thực đơn ${branch ? `Savoris ${branch.name}` : 'Savoris'} | Cảm hứng ẩm thực Việt`, description: websiteContent.description }) }, [branch])
  return <div className="sv-site sv-menu-page" ref={revealRoot}><WebsiteHeader branch={branch}/><main id="sv-main"><section className="sv-menu-intro"><img className="sv-menu-intro-bg" src={branch?.image ?? '/images/gourmet-dishes.webp'} alt="" fetchPriority="high" decoding="async"/><div className="sv-menu-intro-shade" aria-hidden="true"/><div className="sv-menu-intro-inner sv-container"><span className="sv-eyebrow">{branch ? `THỰC ĐƠN · ${branch.code} ${branch.name.toUpperCase()}` : 'THỰC ĐƠN SAVORIS'}</span><h1>Hương vị<br/><em>để nhớ.</em></h1><p>Những món ăn thân quen, được thưởng thức theo cách của bạn.<br/>Chạm vào từng món để xem chi tiết, đặt mang về hoặc đánh giá.</p></div></section><SiteMenuShowcase branch={branch}/><section className="sv-menu-note sv-container"><p>Chạm vào từng món để đặt mang về ngay hoặc mở trang đặt mang về với giỏ hàng của bạn.</p><Link className="sv-button sv-button--filled" to={branch ? `/mang-ve/${branch.code.toLowerCase()}` : '/mang-ve'}>Xem món đang phục vụ</Link><Link className="sv-text-link" to={branch ? `/dat-ban?chi-nhanh=${branch.slug}` : '/dat-ban'}>Đặt bàn tại nhà hàng</Link></section></main><WebsiteFooter branch={branch}/></div>
}
