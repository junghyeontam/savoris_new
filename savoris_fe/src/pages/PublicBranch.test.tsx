import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidatePublicBranchesCache } from '../api/site'
import { AuthProvider } from '../auth'
import { PublicBranch, BranchMenu } from './PublicBranch'
import { Home } from './Home'

describe('Public website without a backend', () => {
  afterEach(() => { cleanup(); invalidatePublicBranchesCache(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
  beforeEach(() => {
    invalidatePublicBranchesCache()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Backend is asleep')))
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    })
    HTMLDialogElement.prototype.close = vi.fn()
  })

  it('renders the homepage and its local images without authenticating, falling back gracefully when backend is asleep', async () => {
    render(<MemoryRouter><AuthProvider><Home/></AuthProvider></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'SAVORIS' })).toBeInTheDocument()
    expect(document.querySelector('.sv-hero-image')).toHaveAttribute('src', '/images/hero-pho.webp')
    expect(document.querySelectorAll('.sv-branch-row')).toHaveLength(4)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).endsWith('/public/branches'))).toBe(true)
  })

  it('renders a branch alias with a correct reservation link and no auth requests even offline', async () => {
    render(<MemoryRouter initialEntries={['/chi-nhanh/hoan-kiem']}><AuthProvider><Routes><Route path="/chi-nhanh/:slug" element={<PublicBranch/>}/></Routes></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('heading', { level: 1, name: /Hoàn Kiếm/ })).toBeInTheDocument()
    expect(document.querySelector('.sv-hero .sv-button')).toHaveAttribute('href', '/dat-ban?chi-nhanh=cn1')
    expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).endsWith('/public/branches'))).toBe(true)
  })

  it('falls back to the editorial dishes when the live menu cannot load, and links to the branch takeaway', async () => {
    render(<MemoryRouter initialEntries={['/chi-nhanh/cn1/thuc-don']}><AuthProvider><Routes><Route path="/chi-nhanh/:slug/thuc-don" element={<BranchMenu/>}/></Routes></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Phở bò' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Xem món đang phục vụ' })).toHaveAttribute('href', '/mang-ve/cn01')
  })

  it('shows the branch menu set up by the admin, with branch prices and chain descriptions', async () => {
    const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.endsWith('/public/menu')) return json({ categories: [{ id: 1, name: 'Khai vị' }], dishes: [{ id: 7, categoryId: 1, name: 'Gỏi cuốn', description: 'Tôm thịt cuốn rau', price: 65000 }] })
      if (url.endsWith('/public/branches')) return json([{ id: 3, code: 'CN01' }])
      if (url.endsWith('/public/branches/3/menu')) return json({ categories: [{ id: 1, name: 'Khai vị' }], menu: [{ menuItemId: 7, categoryId: 1, name: 'Gỏi cuốn', price: 70000, available: true, imageUrl: '/images/menu/KV01.jpg' }] })
      return Promise.reject(new Error(`unexpected ${url}`))
    }))
    render(<MemoryRouter initialEntries={['/chi-nhanh/cn1/thuc-don']}><AuthProvider><Routes><Route path="/chi-nhanh/:slug/thuc-don" element={<BranchMenu/>}/></Routes></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Khai vị' })).toBeInTheDocument()
    const tile = screen.getByRole('button', { name: /Gỏi cuốn, 70\.000/ })
    expect(tile.querySelector('img')).toHaveAttribute('src', '/images/menu/KV01.jpg')
  })

  it('shows a real not-found page for an unknown branch', async () => {
    render(<MemoryRouter initialEntries={['/chi-nhanh/missing']}><AuthProvider><Routes><Route path="/chi-nhanh/:slug" element={<PublicBranch/>}/></Routes></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy chi nhánh' })).toBeInTheDocument()
  })

  it('shows newly added backend branches in the public website, header, and dynamic branch/menu routes', async () => {
    const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.endsWith('/public/branches')) {
        return json([
          { id: 1, code: 'CN01', name: 'Chi nhánh 01' },
          { id: 5, code: 'CN5', name: 'Nghệ An', address: 'Quỳnh Lưu', city: 'Nghệ An' },
        ])
      }
      if (url.endsWith('/public/menu')) {
        return json({ categories: [{ id: 1, name: 'Khai vị' }], dishes: [{ id: 7, categoryId: 1, name: 'Súp lươn xứ Nghệ', description: 'Đậm đà', price: 75000 }] })
      }
      if (url.endsWith('/public/branches/5/menu')) {
        return json({ categories: [{ id: 1, name: 'Khai vị' }], menu: [{ menuItemId: 7, categoryId: 1, name: 'Súp lươn xứ Nghệ', price: 75000, available: true }] })
      }
      return Promise.reject(new Error(`unexpected ${url}`))
    }))

    render(<MemoryRouter><AuthProvider><Home/></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Nghệ An' })).toBeInTheDocument()
    expect(document.querySelector('.sv-venues a[href="/chi-nhanh/cn5"]')).toBeTruthy()
    expect(document.querySelector('.sv-branch-list a[href="/chi-nhanh/cn5"]')).toBeTruthy()
    cleanup()

    render(<MemoryRouter initialEntries={['/chi-nhanh/nghe-an']}><AuthProvider><Routes><Route path="/chi-nhanh/:slug" element={<PublicBranch/>}/></Routes></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('heading', { level: 1, name: /Nghệ An/ })).toBeInTheDocument()
    expect(document.querySelector('.sv-hero .sv-button')).toHaveAttribute('href', '/dat-ban?chi-nhanh=cn5')
    cleanup()

    render(<MemoryRouter initialEntries={['/chi-nhanh/cn5/thuc-don']}><AuthProvider><Routes><Route path="/chi-nhanh/:slug/thuc-don" element={<BranchMenu/>}/></Routes></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('button', { name: /Súp lươn xứ Nghệ/ })).toBeInTheDocument()
  })

  it('keeps customer links in the website footer and omits internal staff portal links', () => {
    render(<MemoryRouter><AuthProvider><Home/></AuthProvider></MemoryRouter>)
    const footerNav = screen.getByRole('navigation', { name: 'Liên kết cuối trang' })
    expect(footerNav).toHaveTextContent('Đặt bàn')
    expect(footerNav).toHaveTextContent('Thực đơn')
    expect(footerNav).toHaveTextContent('Đặt món mang về')
    expect(footerNav).toHaveTextContent('Tài khoản hội viên')
    expect(footerNav).toHaveTextContent('Chăm sóc khách hàng')
    expect(screen.queryByRole('link', { name: /Cổng nhân viên/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Khu vực nhân viên/i })).not.toBeInTheDocument()
    expect(footerNav.querySelector('a[href="/nhan-vien"]')).toBeNull()
    expect(footerNav.querySelector('a[href="/nha-hang/dang-nhap"]')).toBeNull()
  })
})
