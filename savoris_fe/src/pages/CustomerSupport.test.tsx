import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { getWithHeaders, post, postWithHeaders } from '../api/client'
import { CustomerSupport } from './CustomerSupport'

vi.mock('../api/client', async importOriginal => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, post: vi.fn(), getWithHeaders: vi.fn(), postWithHeaders: vi.fn() }
})

describe('CustomerSupport', () => {
  afterEach(() => { cleanup(); sessionStorage.clear() })
  it('submits a support ticket and sends follow-up messages', async () => {
    vi.mocked(post).mockResolvedValue({ referenceCode: 'SV-ABC12345', accessToken: 'test-access-token', status: 'OPEN' } as never)
    vi.mocked(getWithHeaders).mockResolvedValue([
      { id: 1, senderType: 'CUSTOMER', body: 'Món này có đậu phộng không?' },
    ] as never)
    vi.mocked(postWithHeaders).mockResolvedValue([
      { id: 1, senderType: 'CUSTOMER', body: 'Món này có đậu phộng không?' },
      { id: 3, senderType: 'CUSTOMER', body: 'Mình bị dị ứng đậu phộng.' },
      { id: 4, senderType: 'STAFF', body: 'Nhân viên đang kiểm tra cho bạn.' },
    ] as never)
    render(<MemoryRouter initialEntries={['/ho-tro']}><CustomerSupport /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Họ và tên'), { target: { value: 'Nguyễn An' } })
    fireEvent.change(screen.getByLabelText('Số điện thoại'), { target: { value: '0912345678' } })
    fireEvent.change(screen.getByLabelText('Bạn cần hỗ trợ gì?'), { target: { value: 'Món này có đậu phộng không?' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu hỗ trợ' }))
    expect(await screen.findByText(/SV-ABC12345/)).toBeInTheDocument()
    expect(await screen.findByText('Món này có đậu phộng không?')).toBeInTheDocument()
    expect(vi.mocked(post)).toHaveBeenCalledWith('/public/support-tickets', expect.objectContaining({ issue: 'Món này có đậu phộng không?', customerPhone: '0912345678' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Tin nhắn cho nhân viên' }), { target: { value: 'Mình bị dị ứng đậu phộng.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi' }))
    expect(await screen.findByText('Nhân viên đang kiểm tra cho bạn.')).toBeInTheDocument()
    expect(postWithHeaders).toHaveBeenCalledWith('/public/support-tickets/SV-ABC12345/messages', { body: 'Mình bị dị ứng đậu phộng.' }, { 'X-Support-Token': 'test-access-token' })
  })

  it('restores the existing conversation from this browser session', async () => {
    sessionStorage.setItem('savoris.support.active', JSON.stringify({ referenceCode: 'SV-KEEP1234', accessToken: 'session-token', status: 'IN_PROGRESS' }))
    vi.mocked(getWithHeaders).mockResolvedValue([{ id: 8, senderType: 'STAFF', body: 'Nhân viên đã nhận yêu cầu.' }] as never)
    render(<MemoryRouter initialEntries={['/ho-tro']}><CustomerSupport /></MemoryRouter>)
    expect(await screen.findByText('SV-KEEP1234')).toBeInTheDocument()
    expect(await screen.findByText('Nhân viên đã nhận yêu cầu.')).toBeInTheDocument()
    expect(getWithHeaders).toHaveBeenCalledWith('/public/support-tickets/SV-KEEP1234/messages', { 'X-Support-Token': 'session-token' })
  })

  it('syncs RESOLVED ticket status from public status endpoint into UI and sessionStorage', async () => {
    sessionStorage.setItem('savoris.support.active', JSON.stringify({ referenceCode: 'SV-STAT1234', accessToken: 'status-token', status: 'OPEN' }))
    vi.mocked(getWithHeaders).mockImplementation(async (path: string) => {
      if (path === '/public/support-tickets/SV-STAT1234/messages') {
        return [{ id: 10, senderType: 'STAFF', body: 'Đã xử lý xong yêu cầu của bạn.', createdAt: '2026-12-16T10:00:00Z' }] as never
      }
      if (path === '/public/support-tickets/SV-STAT1234') {
        return { referenceCode: 'SV-STAT1234', status: 'RESOLVED' } as never
      }
      return [] as never
    })
    render(<MemoryRouter initialEntries={['/ho-tro']}><CustomerSupport /></MemoryRouter>)
    expect(await screen.findByText('Đã giải quyết')).toBeInTheDocument()
    expect(await screen.findByText('Đã xử lý xong yêu cầu của bạn.')).toBeInTheDocument()
    expect(JSON.parse(sessionStorage.getItem('savoris.support.active') ?? '{}').status).toBe('RESOLVED')
  })
})
