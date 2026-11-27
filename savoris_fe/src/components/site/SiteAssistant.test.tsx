import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { SiteAssistant } from './SiteAssistant'
import { answerQuestion, mentionedBranch } from './assistant-knowledge'

const fetchMock = vi.fn()
function open(path = '/') {
  render(<MemoryRouter initialEntries={[path]}><SiteAssistant /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Mở Trợ lí alibibee' }))
}
function ask(message: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Tin nhắn' }), { target: { value: message } })
  fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }))
}
describe('SiteAssistant', () => {
  beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

  it('answers booking immediately and links to the real booking flow without a request', () => {
    open()
    expect(screen.getByRole('textbox', { name: 'Tin nhắn' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Đặt bàn' }))
    expect(screen.getByText(/Tin nhắn này chưa tạo đặt bàn/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mở trang đặt bàn' })).toHaveAttribute('href', '/dat-ban')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['Thực đơn', 'Chi nhánh & giờ mở cửa', 'Mang về & thanh toán'])('answers %s even with no backend', label => {
    open()
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(screen.getAllByRole('link').length).toBeGreaterThan(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('remembers a branch named in an unaccented follow-up and preserves booking intent', () => {
    open()
    ask('toi muon dat ban cho 4 nguoi luc 19 gio')
    ask('Cau Giay')
    const links = screen.getAllByRole('link', { name: 'Mở trang đặt bàn' })
    expect(links.at(-1)).toHaveAttribute('href', '/dat-ban?chi-nhanh=cn2')
    ask('cho xem menu')
    expect(screen.getByRole('link', { name: 'Khám phá thực đơn' })).toHaveAttribute('href', '/chi-nhanh/cn2/thuc-don')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uses the current branch page when the customer does not name one', () => {
    open('/chi-nhanh/cn3')
    ask('dat ban')
    expect(screen.getByRole('link', { name: 'Mở trang đặt bàn' })).toHaveAttribute('href', '/dat-ban?chi-nhanh=cn3')
  })

  it('does not submit while composing Vietnamese or on Shift+Enter', () => {
    open()
    const input = screen.getByRole('textbox', { name: 'Tin nhắn' })
    fireEvent.change(input, { target: { value: 'đặt bàn' } })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByRole('link', { name: 'Mở trang đặt bàn' })).toBeInTheDocument()
    expect(input).toHaveValue('')
  })

  it('keeps remote AI for other questions and sends only role/content history', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ reply: 'Bạn có thể mô tả thêm yêu cầu nhé.' }), { status: 200 }))
    open()
    ask('hello')
    ask('Có chỗ đỗ xe không?')
    expect(await screen.findByText('Bạn có thể mô tả thêm yêu cầu nhé.')).toBeInTheDocument()
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toContain('/public/ai/chat')
    expect(options.signal).toBeInstanceOf(AbortSignal)
    const body = JSON.parse(options.body)
    expect(body.message).toBe('Có chỗ đỗ xe không?')
    expect(body.history).toHaveLength(3)
    expect(body.history.every((turn: object) => Object.keys(turn).sort().join(',') === 'content,role')).toBe(true)
    expect(screen.getByText('alibibee · AI')).toBeInTheDocument()
  })

  it('offers useful links after a missing endpoint and does not call it repeatedly', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 404 }))
    open()
    ask('Có chỗ đỗ xe không?')
    await screen.findByText(/Mình chưa có thông tin đủ chắc chắn/)
    expect(screen.getByRole('link', { name: 'Xem thực đơn' })).toHaveAttribute('href', '/thuc-don')
    ask('Có wifi không?')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    ask('dat ban')
    expect(screen.getByRole('link', { name: 'Mở trang đặt bàn' })).toBeInTheDocument()
  })

  it.each([503, 429, 500])('recovers from HTTP %s without disabling local help', async status => {
    fetchMock.mockResolvedValue(new Response('{}', { status }))
    open()
    ask('Có wifi không?')
    await screen.findByText(/Mình chưa có thông tin đủ chắc chắn/)
    ask('thuc don')
    expect(screen.getByRole('link', { name: 'Khám phá thực đơn' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('aborts a sleeping request after eight seconds and blocks duplicate sends', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    fetchMock.mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      signal = options.signal
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    open()
    ask('Có wifi không?')
    expect(screen.getByRole('status')).toHaveTextContent('Đang tìm thông tin')
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(8000) })
    expect(signal?.aborted).toBe(true)
    expect(screen.getByText(/Mình chưa có thông tin đủ chắc chắn/)).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    ask('dat ban')
    expect(screen.getByRole('link', { name: 'Mở trang đặt bàn' })).toBeInTheDocument()
  })

  it('handles an invalid AI payload without rendering an empty answer', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ reply: ' ' }), { status: 200 }))
    open(); ask('Có wifi không?')
    expect(await screen.findByText(/Mình chưa có thông tin đủ chắc chắn/)).toBeInTheDocument()
  })

  it('closes with Escape and keeps the conversation when reopened', () => {
    open(); ask('hello')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mở Trợ lí alibibee' }))
    expect(screen.getByText(/Xin chào, mình là trợ lí alibibee/)).toBeInTheDocument()
  })

  it('does not promise live availability, prices, opening hours, cancellations or dietary safety', () => {
    expect(answerQuestion('còn bàn không?')?.content).toContain('chưa thể xác nhận')
    expect(answerQuestion('giá bao nhiêu?')?.content).toContain('không có bảng giá')
    expect(answerQuestion('giờ mở cửa?')?.content).toContain('chưa có')
    expect(answerQuestion('hủy đặt bàn')?.content).toContain('chưa thể')
    expect(answerQuestion('tôi bị dị ứng')?.content).toContain('chưa có thông tin xác nhận')
    expect(mentionedBranch('CN02')?.slug).toBe('cn2')
    expect(mentionedBranch('CN020')).toBeUndefined()
    expect(answerQuestion('gợi ý món ăn cho gia đình')?.topic).toBe('menu')
    expect(answerQuestion('sữa có trong món nào?')?.content ?? '').not.toContain('hủy đặt bàn')
  })
})
