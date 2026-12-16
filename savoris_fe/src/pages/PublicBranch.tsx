import { Link, useParams } from 'react-router-dom'
import { matchWebsiteBranch, usePublicWebsiteBranches } from '../api/site'
import { Loading } from '../components/Feedback'
import { RestaurantWebsite, WebsiteMenu } from '../components/site/RestaurantWebsite'
import './public-branch.css'

export function PublicBranch() {
  const { slug = '' } = useParams()
  const { branches, loaded } = usePublicWebsiteBranches()
  const branch = matchWebsiteBranch(branches, slug)
  if (!branch && !loaded) return <Loading label="Đang tải thông tin chi nhánh…" />
  if (!branch) return <main className="branch-error"><h1>Không tìm thấy chi nhánh</h1><Link to="/">Về trang chủ</Link></main>
  return <RestaurantWebsite branch={branch}/>
}

export function BranchMenu() {
  const { slug } = useParams()
  const { branches, loaded } = usePublicWebsiteBranches()
  const branch = slug ? matchWebsiteBranch(branches, slug) : undefined
  if (slug && !branch && !loaded) return <Loading label="Đang tải thực đơn chi nhánh…" />
  if (slug && !branch) return <main className="branch-error"><h1>Không tìm thấy chi nhánh</h1><Link to="/">Về trang chủ</Link></main>
  return <WebsiteMenu branch={branch}/>
}
