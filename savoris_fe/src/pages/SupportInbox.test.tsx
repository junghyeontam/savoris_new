import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, get } from '../api/client'
import { SupportInbox } from './SupportInbox'

vi.mock('../api/client', async importOriginal => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, get: vi.fn(), api: vi.fn() }
})

describe('SupportInbox', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks() })

  it('shows the customer thread and sends a staff reply into the same conversation', async () => {
    const ticket = {
      id: 41, referenceCode: 'SV-ABC12345', customerName: 'Nguyễn An', customerPhone: '0912345678',
      branchId: 3, issue: 'Món ăn có đậu phộng không?', status: 'OPEN', createdAt: '2026-10-26T10:00:00',
    }
    const history = [
      { id: 1, senderType: 'CUSTOMER', body: ticket.issue },
      { id: 2, senderType: 'ASSISTANT', body: 'Xin chào, tôi là Trợ lí alibibee.' },
    ]
    vi.mocked(get).mockImplementation(async path => path === '/support-tickets' ? [ticket] as never : history as never)
    vi.mocked(api).mockResolvedValue([...history,
      { id: 3, senderType: 'STAFF', body: 'Món này không có đậu phộng.' },
    ] as never)

    render(<SupportInbox />)
    expect((await screen.findAllByText('SV-ABC12345')).length).toBeGreaterThan(0)
    expect(await screen.findByText('Xin chào, tôi là Trợ lí alibibee.')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox', { name: 'Trả lời khách' }), { target: { value: 'Món này không có đậu phộng.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi phản hồi' }))
    expect(await screen.findByText('Món này không có đậu phộng.')).toBeInTheDocument()
    expect(api).toHaveBeenCalledWith('POST', '/support-tickets/41/messages', { body: 'Món này không có đậu phộng.' })
  })

  it('filters the inbox by status and search text', async () => {
    const tickets = [
      { id: 41, referenceCode: 'SV-ABC12345', customerName: 'Nguyễn An', customerPhone: '0912345678', branchId: 3, issue: 'Món ăn có đậu phộng không?', status: 'OPEN', createdAt: '2026-10-26T10:00:00' },
      { id: 42, referenceCode: 'SV-XYZ98765', customerName: 'Trần Bình', customerPhone: '0987654321', branchId: 3, issue: 'Đơn giao bị chậm', status: 'RESOLVED', createdAt: '2026-10-26T11:00:00' },
    ]
    vi.mocked(get).mockImplementation(async path => path === '/support-tickets' ? tickets as never : [] as never)
    render(<SupportInbox />)
    expect(await screen.findByRole('button', { name: /SV-ABC12345/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /SV-XYZ98765/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Mới\d+$/ }))
    expect(screen.getByRole('button', { name: /SV-ABC12345/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /SV-XYZ98765/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Tất cả\d+$/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm yêu cầu hỗ trợ' }), { target: { value: '0987654321' } })
    expect(screen.getByRole('button', { name: /SV-XYZ98765/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /SV-ABC12345/ })).not.toBeInTheDocument()
  })

  it('takes a ticket without a branch for the branch the staff member works in', async () => {
    const ticket = { id: 50, referenceCode: 'HT261125-AB2C', customerName: 'Lê Chi', customerPhone: '0900000000', branchId: null, issue: 'Tôi muốn hỏi về hoá đơn', status: 'OPEN', createdAt: '2026-11-25T09:00:00' }
    vi.mocked(get).mockImplementation(async path => path === '/support-tickets' ? [ticket] as never : [] as never)
    vi.mocked(api).mockResolvedValue({} as never)

    render(<SupportInbox claimBranchId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Nhận xử lý' }))
    await vi.waitFor(() => expect(api).toHaveBeenCalledWith('PATCH', '/support-tickets/50', { status: 'IN_PROGRESS', branchId: 7 }))
  })
})
