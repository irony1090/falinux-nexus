import { useStore } from '@/common/util/useStore'
import { authStore, ended, login, logout, refresh, type AuthSnapshot } from './auth.store'

export const useAuth = (): AuthSnapshot & { guest: boolean; login: typeof login; logout: typeof logout; refresh: typeof refresh; ended: typeof ended } => {
  const snapshot = useStore(authStore)
  return { ...snapshot, guest: !!snapshot.auth?.guest, login, logout, refresh, ended }
}
