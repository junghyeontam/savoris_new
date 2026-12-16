import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadExcel } from '../admin/shared'
import { get, post, put } from '../api/client'
import { confirmDialog } from '../components/ui/Dialog'
import { Stock } from './Stock'

let mockBranchId: number | undefined = 1
let mockCan: (permission: string) => boolean = () => true

vi.mock('../auth', () => ({
  useAuth: () => ({
    branchId: mockBranchId,
    branches: [
      { id: 1, code: 'CN01', name: 'Hoàn Kiếm', address: '12 Lý Quốc Sư', city: 'Hà Nội', status: 'ACTIVE' },
      { id: 2, code: 'CN02', name: 'Cầu Giấy', address: '88 Cầu Giấy', city: 'Hà Nội', status: 'ACTIVE' },
    ],
    can: (p: string) => mockCan(p),
  }),
}))
vi.mock('../components/Toast', () => ({ useToast: () => vi.fn() }))
vi.mock('../components/ui/Dialog', () => ({ confirmDialog: vi.fn() }))
vi.mock('../admin/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../admin/shared')>()
  return { ...actual, downloadExcel: vi.fn() }
})
vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, get: vi.fn(), post: vi.fn(), put: vi.fn() }
})

describe('Stock simplified 3-tab page', () => {
  beforeEach(() => {
    mockBranchId = 1
    mockCan = () => true
    vi.clearAllMocks()
    vi.mocked(confirmDialog).mockResolvedValue(true)
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/ingredients') {
        return [
          { id: 5, code: 'NL0001', name: 'Thịt bò', unit: 'kg', minStock: 5 },
          { id: 6, code: 'NL0002', name: 'Bánh phở', unit: 'kg', minStock: 10 },
        ] as never
      }
      if (path === '/inventory/branch/1') {
        return [
          { id: 1, branchId: 1, ingredientId: 5, quantity: 20, avgUnitCost: 200000 },
          { id: 2, branchId: 1, ingredientId: 6, quantity: 4, avgUnitCost: 25000 },
        ] as never
      }
      if (path === '/inventory/branch/1/low-stock') {
        return [{ id: 2, branchId: 1, ingredientId: 6, quantity: 4, avgUnitCost: 25000 }] as never
      }
      if (path === '/suppliers') {
        return [{ id: 10, name: 'NCC Thịt Sạch', phone: '0912345678', isActive: true }] as never
      }
      if (path === '/purchase-orders/branch/1') {
        return [
          {
            id: 101,
            code: 'PN-001',
            branchId: 1,
            supplierId: 10,
            supplierName: 'NCC Thịt Sạch',
            status: 'RECEIVED',
            totalAmount: 1000000,
            receivedAmount: 1000000,
            paidAmount: 0,
            payableAmount: 1000000,
            paymentStatus: 'UNPAID',
            receivedAt: '2026-12-16T09:00:00',
            items: [{ id: 1, ingredientId: 5, ingredientName: 'Thịt bò', unit: 'kg', quantity: 5, receivedQuantity: 5, unitPrice: 200000 }],
          },
        ] as never
      }
      if (path === '/inventory/branch/1/movements') {
        return [
          {
            id: 201,
            branchId: 1,
            ingredientId: 5,
            ingredientName: 'Thịt bò',
            unit: 'kg',
            type: 'IMPORT',
            quantity: 5,
            unitCost: 200000,
            note: 'Nhập hàng PN-001',
            createdBy: 3,
            createdByName: 'Quản lý CN01',
            createdAt: '2026-12-16T09:00:00',
          },
          {
            id: 202,
            branchId: 1,
            ingredientId: 6,
            ingredientName: 'Bánh phở',
            unit: 'kg',
            type: 'WASTE',
            quantity: -1.5,
            unitCost: 25000,
            note: 'Hết hạn',
            createdBy: 3,
            createdByName: 'Quản lý CN01',
            createdAt: '2026-12-16T10:00:00',
          },
        ] as never
      }
      return [] as never
    })
    vi.mocked(post).mockResolvedValue({ id: 99, name: 'NCC Mới' } as never)
    vi.mocked(put).mockResolvedValue({} as never)
  })

  afterEach(() => cleanup())

  it('renders 3 tabs, hides legacy FEFO batches and transfers, and supports save button + waste modal', async () => {
    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>,
    )

    expect(await screen.findByText('Thịt bò')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Tồn kho/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Nhập hàng/ })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Lịch sử xuất \/ nhập/ })).toBeInTheDocument()

    // Legacy FEFO & 4-step Stock Transfer sections must not appear or be fetched
    expect(screen.queryByText(/Lô hàng đang tồn/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Điều chuyển kho giữa chi nhánh/)).not.toBeInTheDocument()
    expect(get).not.toHaveBeenCalledWith('/inventory/branch/1/batches')
    expect(get).not.toHaveBeenCalledWith('/stock-transfers?branchId=1')

    // Shows minStock and avgUnitCost
    expect(screen.getByText('5 kg')).toBeInTheDocument()
    expect(screen.getByText('200.000 ₫')).toBeInTheDocument()

    // Explicit Save button submits stock count
    const beefRow = screen.getByText('Thịt bò').closest('tr')!
    const input = within(beefRow).getByLabelText('Số kiểm kho Thịt bò')
    fireEvent.change(input, { target: { value: '18' } })
    fireEvent.click(within(beefRow).getByRole('button', { name: /Lưu/ }))
    await waitFor(() => expect(put).toHaveBeenCalledWith('/inventory/branch/1/ingredient/5', { quantity: 18, notes: 'Kiểm kho' }))

    // Waste modal validates & submits POST /inventory/branch/1/waste
    const noodleRow = screen.getByText('Bánh phở').closest('tr')!
    fireEvent.click(within(noodleRow).getByRole('button', { name: /Hủy/ }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Báo hủy / hao hụt: Bánh phở')

    fireEvent.change(screen.getByPlaceholderText('VD: 1.5'), { target: { value: '1.5' } })
    fireEvent.change(screen.getByPlaceholderText('VD: Hết hạn sử dụng, hư hỏng bảo quản'), { target: { value: 'Hỏng bảo quản' } })
    fireEvent.click(screen.getByRole('button', { name: /Ghi nhận hủy/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/inventory/branch/1/waste', {
      ingredientId: 6,
      quantity: 1.5,
      reason: 'Hỏng bảo quản',
    }))
  })

  it('opens StockImport modal and submits /inventory/branch/1/import', async () => {
    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Khai báo nguyên liệu \/ Excel/ }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Khai báo nguyên liệu & tồn đầu')

    fireEvent.change(screen.getByPlaceholderText('Thịt bò'), { target: { value: 'Nước mắm' } })
    fireEvent.change(screen.getByPlaceholderText('kg'), { target: { value: 'lít' } })
    fireEvent.change(screen.getByLabelText(/Tồn hiện tại/), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu tồn đầu/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/inventory/branch/1/import', {
      rows: [{ name: 'Nước mắm', unit: 'lít', quantity: 12, minStock: undefined }],
    }))
  })

  it('supports quick-adding supplier, 1-step direct receive, and settling unpaid receipt in Nhập hàng tab', async () => {
    vi.mocked(post).mockImplementation(async (path) => {
      if (path === '/suppliers') return { id: 25, name: 'NCC Hải Sản', phone: '0987654321', isActive: true } as never
      return { id: 102, code: 'PN-002', status: 'RECEIVED', paymentStatus: 'PAID' } as never
    })

    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('tab', { name: /Nhập hàng/ }))
    expect(await screen.findByText('Nhập hàng vào kho')).toBeInTheDocument()

    // Quick-add supplier with Vietnamese phone normalization
    fireEvent.click(screen.getByRole('button', { name: /Thêm NCC/ }))
    fireEvent.change(screen.getByPlaceholderText('VD: Thực phẩm Sạch Hà Nội'), { target: { value: 'NCC Hải Sản' } })
    fireEvent.change(screen.getByPlaceholderText('0912345678'), { target: { value: '+84 987 654 321' } })
    fireEvent.click(screen.getByRole('button', { name: /Lưu NCC/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/suppliers', {
      name: 'NCC Hải Sản',
      phone: '0987654321',
    }))
    await waitFor(() => expect(screen.queryByPlaceholderText('VD: Thực phẩm Sạch Hà Nội')).not.toBeInTheDocument())

    // Fill 1-step direct receive (walk-in / no supplier selected)
    fireEvent.change(screen.getByLabelText('Nhà cung cấp'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Nguyên liệu'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Số lượng'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Đơn giá (đ)'), { target: { value: '200000' } })
    fireEvent.change(screen.getByPlaceholderText('VD: Giao buổi sáng, hóa đơn #12'), { target: { value: 'Mua chợ sáng' } })
    fireEvent.click(screen.getByRole('button', { name: /Nhập kho ngay/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/purchase-orders/direct-receive', {
      branchId: 1,
      supplierId: null,
      note: 'Mua chợ sáng',
      paid: true,
      paymentMethod: 'CASH',
      items: [{ ingredientId: 5, quantity: 10, unitPrice: 200000 }],
    }))

    // Settle unpaid existing receipt PN-001
    fireEvent.click(screen.getByRole('button', { name: /Thanh toán đủ/ }))
    await waitFor(() => expect(confirmDialog).toHaveBeenCalled())
    await waitFor(() => expect(post).toHaveBeenCalledWith('/purchase-orders/101/payments', {
      amount: 1000000,
      method: 'CASH',
    }))
  })

  it('renders movement history tab with signed quantities, staff names, and type filter', async () => {
    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>,
    )

    fireEvent.click(await screen.findByRole('tab', { name: /Lịch sử xuất \/ nhập/ }))
    expect(await screen.findByText('Nhập hàng PN-001')).toBeInTheDocument()
    expect(screen.getByText('+5 kg')).toBeInTheDocument()
    expect(screen.getByText('-1,5 kg')).toBeInTheDocument()
    expect(screen.getAllByText('Quản lý CN01').length).toBeGreaterThanOrEqual(2)

    // Filter by WASTE
    fireEvent.change(screen.getByLabelText('Loại'), { target: { value: 'WASTE' } })
    expect(screen.queryByText('Nhập hàng PN-001')).not.toBeInTheDocument()
    expect(screen.getByText('Hết hạn')).toBeInTheDocument()
  })

  it('supports Toàn chuỗi view for Admin/OWNER across all branches without low-stock bleed and lets Admin receive into a chosen branch', async () => {
    mockBranchId = undefined
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/ingredients') {
        return [{ id: 5, code: 'NL0001', name: 'Thịt bò', unit: 'kg', minStock: 5 }] as never
      }
      if (path === '/inventory') {
        return [
          { id: 1, branchId: 1, branchName: 'Hoàn Kiếm', ingredientId: 5, quantity: 20, avgUnitCost: 200000 },
          { id: 2, branchId: 2, branchName: 'Cầu Giấy', ingredientId: 5, quantity: 2, avgUnitCost: 210000 },
        ] as never
      }
      if (path === '/inventory/low-stock') {
        // Only Cầu Giấy (branch 2) is low on Thịt bò; Hoàn Kiếm (branch 1) is NOT low
        return [{ id: 2, branchId: 2, branchName: 'Cầu Giấy', ingredientId: 5, quantity: 2, avgUnitCost: 210000 }] as never
      }
      if (path === '/suppliers') {
        return [{ id: 10, name: 'NCC Thịt Sạch', isActive: true }] as never
      }
      if (path === '/purchase-orders') {
        return [
          {
            id: 201,
            code: 'PN-CN2',
            branchId: 2,
            branchName: 'Cầu Giấy',
            supplierId: 10,
            supplierName: 'NCC Thịt Sạch',
            status: 'RECEIVED',
            totalAmount: 420000,
            receivedAmount: 420000,
            paidAmount: 420000,
            payableAmount: 0,
            paymentStatus: 'PAID',
            receivedAt: '2026-12-16T11:00:00',
            items: [{ id: 1, ingredientId: 5, ingredientName: 'Thịt bò', unit: 'kg', quantity: 2, receivedQuantity: 2, unitPrice: 210000 }],
          },
        ] as never
      }
      if (path === '/inventory/movements') {
        return [
          {
            id: 301,
            branchId: 2,
            branchName: 'Cầu Giấy',
            ingredientId: 5,
            ingredientName: 'Thịt bò',
            unit: 'kg',
            type: 'IMPORT',
            quantity: 2,
            unitCost: 210000,
            note: 'Nhập hàng PN-CN2',
            createdByName: 'Chủ chuỗi',
            createdAt: '2026-12-16T11:00:00',
          },
        ] as never
      }
      return [] as never
    })
    vi.mocked(post).mockResolvedValue({ id: 202, code: 'PN-CN2-NEW', status: 'RECEIVED' } as never)

    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Kho & nhập hàng · Toàn chuỗi/)).toBeInTheDocument()
    expect(get).toHaveBeenCalledWith('/inventory')
    expect(get).toHaveBeenCalledWith('/inventory/low-stock')
    expect(get).toHaveBeenCalledWith('/purchase-orders')
    expect(get).toHaveBeenCalledWith('/inventory/movements')

    // Branch overview cards are removed; compact branch dropdown remains
    expect(screen.queryByLabelText('Tổng quan kho theo cửa hàng')).not.toBeInTheDocument()

    // Only 1 row (Cầu Giấy) should have the "Sắp hết" badge (never bleeding onto Hoàn Kiếm)
    expect(screen.getAllByText('Sắp hết')).toHaveLength(1)

    // Filter table by branch 1 (Hoàn Kiếm) -> Cầu Giấy row disappears
    fireEvent.change(screen.getByLabelText('Lọc chi nhánh tồn kho'), { target: { value: '1' } })
    expect(screen.queryByText('210.000 ₫')).not.toBeInTheDocument()
    expect(screen.getByText('200.000 ₫')).toBeInTheDocument()

    // Tab Nhập hàng: select branch 2 (Cầu Giấy) and submit 1-step direct receive
    fireEvent.click(screen.getByRole('tab', { name: /Nhập hàng/ }))
    fireEvent.change(await screen.findByLabelText('Nhập vào chi nhánh'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Nguyên liệu'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Số lượng'), { target: { value: '5' } })
    fireEvent.change(screen.getByLabelText('Đơn giá (đ)'), { target: { value: '200000' } })
    fireEvent.click(screen.getByRole('button', { name: /Nhập kho ngay/ }))

    await waitFor(() => expect(post).toHaveBeenCalledWith('/purchase-orders/direct-receive', {
      branchId: 2,
      supplierId: null,
      note: undefined,
      paid: true,
      paymentMethod: 'CASH',
      items: [{ ingredientId: 5, quantity: 5, unitPrice: 200000 }],
    }))

    // Tab Lịch sử shows branch column
    fireEvent.click(screen.getByRole('tab', { name: /Lịch sử xuất \/ nhập/ }))
    expect(await screen.findByText('Nhập hàng PN-CN2')).toBeInTheDocument()
    expect(screen.getByLabelText('Lọc chi nhánh lịch sử')).toBeInTheDocument()
  })

  it('renders read-only Toàn chuỗi view for OWNER without STOCK_MANAGE permission', async () => {
    mockBranchId = undefined
    mockCan = (p) => p !== 'STOCK_MANAGE'
    vi.mocked(get).mockImplementation(async (path) => {
      if (path === '/ingredients') return [{ id: 5, code: 'NL0001', name: 'Thịt bò', unit: 'kg', minStock: 5 }] as never
      if (path === '/inventory') {
        return [
          { id: 1, branchId: 1, branchName: 'Hoàn Kiếm', ingredientId: 5, quantity: 20, avgUnitCost: 200000 },
          { id: 2, branchId: 2, branchName: 'Cầu Giấy', ingredientId: 5, quantity: 2, avgUnitCost: 210000 },
        ] as never
      }
      if (path === '/inventory/low-stock') {
        return [{ id: 2, branchId: 2, branchName: 'Cầu Giấy', ingredientId: 5, quantity: 2, avgUnitCost: 210000 }] as never
      }
      if (path === '/purchase-orders') {
        return [{
          id: 201, code: 'PN-CN2', branchId: 2, branchName: 'Cầu Giấy', supplierId: 10, supplierName: 'NCC Thịt Sạch',
          status: 'RECEIVED', totalAmount: 420000, receivedAmount: 420000, paidAmount: 420000, payableAmount: 0, paymentStatus: 'PAID',
          receivedAt: '2026-12-16T11:00:00',
          items: [{ id: 1, ingredientId: 5, ingredientName: 'Thịt bò', unit: 'kg', quantity: 2, receivedQuantity: 2, unitPrice: 210000 }],
        }] as never
      }
      if (path === '/inventory/movements') {
        return [{
          id: 301, branchId: 2, branchName: 'Cầu Giấy', ingredientId: 5, ingredientName: 'Thịt bò', unit: 'kg',
          type: 'IMPORT', quantity: 2, unitCost: 210000, note: 'Nhập hàng PN-CN2', createdByName: 'Quản lý CN02', createdAt: '2026-12-16T11:00:00',
        }] as never
      }
      return [] as never
    })

    render(
      <MemoryRouter>
        <Stock />
      </MemoryRouter>,
    )

    expect(await screen.findByText(/Kho & nhập hàng · Toàn chuỗi/)).toBeInTheDocument()
    expect(screen.getByText('200.000 ₫')).toBeInTheDocument()
    expect(screen.getByText('210.000 ₫')).toBeInTheDocument()
    // Read-only: no mutation buttons, but OWNER keeps Excel export across all 3 tabs
    expect(screen.queryByRole('button', { name: /Khai báo nguyên liệu/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Lưu/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Hủy/ })).not.toBeInTheDocument()
    const exportBtn = screen.getByRole('button', { name: /Xuất Excel/ })
    fireEvent.click(exportBtn)
    expect(downloadExcel).toHaveBeenCalledWith(
      expect.stringMatching(/^ton-kho-toan-chuoi-/),
      'Tồn kho',
      expect.any(Array),
      expect.arrayContaining([
        expect.arrayContaining(['Hoàn Kiếm', 'NL0001', 'Thịt bò', 'kg', 20, 5, 200000, 'Đủ hàng']),
        expect.arrayContaining(['Cầu Giấy', 'NL0001', 'Thịt bò', 'kg', 2, 5, 210000, 'Sắp hết']),
      ]),
    )

    // Tab Nhập hàng: sees receipts across stores, read-only note, and exports Excel
    fireEvent.click(screen.getByRole('tab', { name: /Nhập hàng/ }))
    expect(await screen.findByText('PN-CN2')).toBeInTheDocument()
    expect(screen.getByText(/Chế độ xem toàn chuỗi/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nhập kho ngay/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Xuất Excel/ }))
    expect(downloadExcel).toHaveBeenCalledWith(
      expect.stringMatching(/^phieu-nhap-kho-toan-chuoi-/),
      'Phiếu nhập hàng',
      expect.any(Array),
      expect.arrayContaining([
        expect.arrayContaining(['Cầu Giấy', 'PN-CN2', 'NCC Thịt Sạch']),
      ]),
    )

    // Tab Lịch sử: sees movements across stores and exports Excel
    fireEvent.click(screen.getByRole('tab', { name: /Lịch sử xuất \/ nhập/ }))
    expect(await screen.findByText('Nhập hàng PN-CN2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Xuất Excel/ }))
    expect(downloadExcel).toHaveBeenCalledWith(
      expect.stringMatching(/^lich-su-kho-toan-chuoi-/),
      'Lịch sử kho',
      expect.any(Array),
      expect.arrayContaining([
        expect.arrayContaining(['Cầu Giấy', expect.any(String), 'Nhập hàng', 'Thịt bò', 'kg', 2]),
      ]),
    )
  })
})
