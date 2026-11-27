import { Link, useParams } from 'react-router-dom'
import { RestaurantWebsite, WebsiteMenu } from '../components/site/RestaurantWebsite'
import { findWebsiteBranch } from '../content/website'

export function PublicBranch() {
  const { slug = '' } = useParams()
  const branch = findWebsiteBranch(slug)
  if (!branch) return <main className="branch-error"><h1>Không tìm thấy chi nhánh</h1><Link to="/">Về trang chủ</Link></main>
  return <RestaurantWebsite branch={branch}/>
}

export function BranchMenu() {
  const { slug } = useParams()
  const branch = slug ? findWebsiteBranch(slug) : undefined
  if (slug && !branch) return <main className="branch-error"><h1>Không tìm thấy chi nhánh</h1><Link to="/">Về trang chủ</Link></main>
  return <WebsiteMenu branch={branch}/>
}
