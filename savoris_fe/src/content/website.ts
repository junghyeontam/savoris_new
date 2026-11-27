/** Public editorial content ships with the frontend; it never needs a CMS request. */
export interface WebsiteBranch {
  code: string
  slug: string
  name: string
  address: string
  city: string
  image: string
  description: string
  aliases: string[]
}

export const websiteBranches: WebsiteBranch[] = [
  { code: 'CN01', slug: 'cn1', name: 'Hoàn Kiếm', address: 'Hoàn Kiếm', city: 'Hà Nội', image: '/images/restaurant-interior.webp', description: 'Một điểm hẹn giữa nhịp sống phố cổ. Chậm lại bên bàn ăn, để câu chuyện được nối dài qua những hương vị thân quen.', aliases: ['cn01', 'hoan-kiem'] },
  { code: 'CN02', slug: 'cn2', name: 'Cầu Giấy', address: 'Cầu Giấy', city: 'Hà Nội', image: '/images/beef-steak-wine.webp', description: 'Dành một khoảng thời gian thật riêng cho bữa ăn cùng bạn bè, gia đình và những người bạn muốn gặp.', aliases: ['cn02', 'cau-giay'] },
  { code: 'CN03', slug: 'cn3', name: 'Tây Hồ', address: 'Tây Hồ', city: 'Hà Nội', image: '/images/fine-dining-tokyo.webp', description: 'Hương vị Việt, một bữa ăn thong thả và những cuộc trò chuyện không cần vội. Hẹn gặp bạn tại Tây Hồ.', aliases: ['cn03', 'tay-ho'] },
  { code: 'CN04', slug: 'cn4', name: 'Long Biên', address: 'Long Biên', city: 'Hà Nội', image: '/images/gourmet-dishes.webp', description: 'Một cuộc hẹn mới, một hương vị quen. Cùng Savoris dành sự trọn vẹn cho những khoảnh khắc quây quần.', aliases: ['cn04', 'long-bien'] },
]

export function findWebsiteBranch(slug: string) {
  const key = slug.toLowerCase()
  return websiteBranches.find(branch => branch.slug === key || branch.aliases.includes(key))
}

export const websiteContent = {
  name: 'SAVORIS',
  description: 'Ẩm thực Việt, tinh tế trong từng khoảnh khắc. Khám phá những hương vị thân quen trong một trải nghiệm mới cùng Savoris tại Hà Nội.',
  hero: { src: '/images/hero-pho.webp', alt: 'Phở bò Việt Nam với rau thơm và nước dùng đậm đà' },
  stories: [
    { label: 'TINH THẦN SAVORIS', title: 'Thân quen.\nMà khác biệt.', body: 'Có những hương vị chỉ cần chạm đến là đã thấy gần gũi. Từ bát phở nghi ngút khói đến mâm cơm sum vầy, Savoris kể lại câu chuyện ẩm thực Việt bằng sự chăm chút trong từng chi tiết.', image: '/images/gourmet-dishes.webp', alt: 'Những món ăn được trình bày tinh tế trên bàn tiệc', link: '#thuc-don', linkText: 'Khám phá ẩm thực' },
    { label: 'HƯƠNG VỊ CỦA NHỮNG CUỘC GẶP', title: 'Một bàn ăn.\nNhiều câu chuyện.', body: 'Một bữa ăn ngon luôn có chỗ cho sự sẻ chia. Giữa sắc xanh của rau thơm, vị đậm đà của món chính và những câu chuyện bên bàn, mỗi cuộc gặp đều có hương vị riêng.', image: '/images/mam-com.webp', alt: 'Mâm cơm Việt với nhiều món ăn để cùng nhau chia sẻ', link: '/dat-ban', linkText: 'Hẹn một bữa cùng nhau' },
  ],
  dishes: [
    { name: 'Phở bò', category: 'HƯƠNG VỊ HÀ NỘI', description: 'Nước dùng đậm đà, bánh phở mềm và hương rau thơm đặc trưng.', image: '/images/pho-top.webp', alt: 'Tô phở bò cùng hành và rau thơm' },
    { name: 'Bún chả', category: 'MÓN VIỆT THÂN QUEN', description: 'Chả nướng, bún tươi và rau xanh — một cuộc gặp của những vị quen.', image: '/images/bun-cha.webp', alt: 'Bún chả Hà Nội được bày cùng rau sống' },
    { name: 'Bò áp chảo', category: 'CẢM HỨNG ĐƯƠNG ĐẠI', description: 'Một cách thưởng thức mới, để vị ngon của nguyên liệu lên tiếng.', image: '/images/sliced-steak.webp', alt: 'Thịt bò áp chảo được cắt lát và trình bày trên đĩa' },
  ],
  gallery: [
    { src: '/images/restaurant-interior.webp', alt: 'Ánh sáng dịu và bàn ăn tại không gian nhà hàng' },
    { src: '/images/gourmet-dishes.webp', alt: 'Những món ăn và cách trình bày trên bàn' },
    { src: '/images/beef-steak-wine.webp', alt: 'Bữa tối với món bò và ly rượu' },
    { src: '/images/bun-cha.webp', alt: 'Bún chả, một hương vị đặc trưng của Hà Nội' },
    { src: '/images/fine-dining-tokyo.webp', alt: 'Chi tiết một bàn ăn được chuẩn bị chỉn chu' },
    { src: '/images/pho-top.webp', alt: 'Phở Việt, nét thân quen trong ẩm thực Savoris' },
  ],
}
