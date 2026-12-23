import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { confirmDialog } from './Dialog'

describe('confirmDialog floating top bar', () => {
  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
  })

  it('renders a compact floating alertdialog bar and resolves true on confirm', async () => {
    let promise!: Promise<boolean>
    await act(async () => {
      promise = confirmDialog({
        title: 'Ẩn món "Lẩu hải sản chua cay"?',
        message: 'Lịch sử đơn hàng sẽ được giữ lại.',
        confirmLabel: 'Ẩn món',
        danger: true,
      })
    })

    const bar = await screen.findByRole('alertdialog')
    expect(bar.className).toContain('confirm-bar')
    expect(bar.className).toContain('confirm-bar--danger')
    expect(screen.getByText('Ẩn món "Lẩu hải sản chua cay"?')).toBeTruthy()
    expect(screen.getByText('Lịch sử đơn hàng sẽ được giữ lại.')).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ẩn món' }))
    })
    await expect(promise).resolves.toBe(true)
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
  })

  it('resolves false on cancel click and Escape key', async () => {
    let p1!: Promise<boolean>
    await act(async () => {
      p1 = confirmDialog({ title: 'Xác nhận thao tác?' })
    })
    await screen.findByRole('alertdialog')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Huỷ' }))
    })
    await expect(p1).resolves.toBe(false)

    let p2!: Promise<boolean>
    await act(async () => {
      p2 = confirmDialog({ title: 'Đóng bằng Esc?' })
    })
    await screen.findByRole('alertdialog')
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' })
    })
    await expect(p2).resolves.toBe(false)
  })
})
