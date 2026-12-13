import { describe, expect, it } from 'vitest'
import { branchLabel, isCloudinaryImageUrl, publicBranchDisplayName, resolvePublicBranch } from './site'

describe('isCloudinaryImageUrl', () => {
  it('accepts secure Cloudinary image delivery URLs only', () => {
    expect(isCloudinaryImageUrl('https://res.cloudinary.com/savoris/image/upload/v123/photo.webp')).toBe(true)
    expect(isCloudinaryImageUrl('http://res.cloudinary.com/savoris/image/upload/photo.png')).toBe(false)
    expect(isCloudinaryImageUrl('https://example.com/photo.png')).toBe(false)
    expect(isCloudinaryImageUrl('')).toBe(false)
  })
})

describe('branchLabel', () => {
  it('combines the branch code with its clean district name', () => {
    expect(branchLabel({ code: 'CN01', name: 'Hoàn Kiếm' })).toBe('CN01 · Hoàn Kiếm')
  })
})

describe('resolvePublicBranch & publicBranchDisplayName', () => {
  it('maps generic seed placeholders CN01..CN04 to Hanoi district locations', () => {
    expect(resolvePublicBranch({ code: 'CN01', name: 'Chi nhánh 01', address: 'Chưa cập nhật', city: 'Chưa cập nhật' })).toEqual({
      code: 'CN01', name: 'Hoàn Kiếm', slug: 'cn1', address: 'Hoàn Kiếm', city: 'Hà Nội',
    })
    expect(resolvePublicBranch({ code: 'CN02', name: 'Chi nhánh 02', address: 'Chưa cập nhật', city: 'Chưa cập nhật' })).toEqual({
      code: 'CN02', name: 'Cầu Giấy', slug: 'cn2', address: 'Cầu Giấy', city: 'Hà Nội',
    })
    expect(resolvePublicBranch({ code: 'CN03', name: 'Chi nhánh 03', address: 'Chưa cập nhật', city: 'Chưa cập nhật' })).toEqual({
      code: 'CN03', name: 'Tây Hồ', slug: 'cn3', address: 'Tây Hồ', city: 'Hà Nội',
    })
    expect(resolvePublicBranch({ code: 'CN04', name: 'Chi nhánh 04', address: 'Chưa cập nhật', city: 'Chưa cập nhật' })).toEqual({
      code: 'CN04', name: 'Long Biên', slug: 'cn4', address: 'Long Biên', city: 'Hà Nội',
    })
  })

  it('preserves custom non-placeholder branch names and addresses without inventing city when omitted', () => {
    expect(resolvePublicBranch({ code: 'CN01', name: 'Hoàn Kiếm', slug: 'hoan-kiem', address: 'Số 1 phố Mẫu' })).toEqual({
      code: 'CN01', name: 'Hoàn Kiếm', slug: 'hoan-kiem', address: 'Số 1 phố Mẫu', city: undefined,
    })
  })

  it('resolves generic branch display names while preserving custom branch labels', () => {
    expect(publicBranchDisplayName('Chi nhánh 01')).toBe('CN01 · Hoàn Kiếm')
    expect(publicBranchDisplayName('Savoris Hoàn Kiếm')).toBe('Savoris Hoàn Kiếm')
  })
})

