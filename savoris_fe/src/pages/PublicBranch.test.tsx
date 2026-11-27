import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../auth'
import { PublicBranch, BranchMenu } from './PublicBranch'
import { Home } from './Home'

describe('Public website without a backend', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Backend is asleep')))
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    HTMLDialogElement.prototype.close = vi.fn()
  })

  it('renders the homepage and its local images without authenticating or fetching CMS data', () => {
    render(<MemoryRouter><AuthProvider><Home/></AuthProvider></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: 'SAVORIS' })).toBeInTheDocument()
    expect(document.querySelector('.sv-hero-image')).toHaveAttribute('src', '/images/hero-pho.webp')
    expect(document.querySelectorAll('.sv-branch-row')).toHaveLength(4)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('renders a branch alias with a correct reservation link and no API calls', () => {
    render(<MemoryRouter initialEntries={['/chi-nhanh/hoan-kiem']}><AuthProvider><Routes><Route path="/chi-nhanh/:slug" element={<PublicBranch/>}/></Routes></AuthProvider></MemoryRouter>)
    expect(screen.getByRole('heading', { level: 1, name: /Hoàn Kiếm/ })).toBeInTheDocument()
    expect(document.querySelector('.sv-hero .sv-button')).toHaveAttribute('href', '/dat-ban?chi-nhanh=cn1')
    expect(fetch).not.toHaveBeenCalled()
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

  it('shows a real not-found page for an unknown branch', () => {
    render(<MemoryRouter initialEntries={['/chi-nhanh/missing']}><Routes><Route path="/chi-nhanh/:slug" element={<PublicBranch/>}/></Routes></MemoryRouter>)
    expect(screen.getByRole('heading', { name: 'Không tìm thấy chi nhánh' })).toBeInTheDocument()
    expect(fetch).not.toHaveBeenCalled()
  })
})
