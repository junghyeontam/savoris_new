import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider, useToast } from './Toast'

function Demo() {
  const toast = useToast()
  return (
    <>
      <button type="button" onClick={() => toast('Đã lưu thành công')}>Thông báo</button>
      <button type="button" onClick={() => toast('Không thể xóa khách hàng đã phát sinh đơn hàng.', true)}>Báo lỗi</button>
    </>
  )
}

describe('ToastProvider', () => {
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('shows error toast and dismisses immediately on close button click', () => {
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Báo lỗi' }))
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Không thể xóa khách hàng đã phát sinh đơn hàng.')
    expect(alert).toHaveClass('toast', 'bad')

    fireEvent.click(screen.getByRole('button', { name: 'Đóng thông báo' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('auto-dismisses toast after timeout', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Demo />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Thông báo' }))
    expect(screen.getByRole('status')).toHaveTextContent('Đã lưu thành công')

    act(() => {
      vi.advanceTimersByTime(3300)
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
