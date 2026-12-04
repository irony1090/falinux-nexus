import { AdminDesk } from '../feature/admin/AdminDesk'
import { adminSpec, mineSpec } from '../feature/member/memberSpec'
import { updSpec } from '../feature/updater/updSpec'

// 관리 탁자 페이지 셋(F7): 같은 틀, 약속(spec)만 다름
export const DevicesPage = () => <AdminDesk spec={mineSpec} />
export const AdminPage = () => <AdminDesk spec={adminSpec} />
export const UpdaterPage = () => <AdminDesk spec={updSpec} />
