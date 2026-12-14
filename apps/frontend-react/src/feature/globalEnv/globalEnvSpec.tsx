import { mdiApplicationVariableOutline } from '@mdi/js'
import type { Theme } from '@mui/material'
import type { AdminKind } from '@/feature/admin/spec'

// /admin 관리 탁자에 들어가는 환경 변수 목록 카드(GE): lenv 하나. 탁자에 붙이는 일은 관리자 spec이 함
export const envColor = (t: Theme) => (t.palette.mode === 'dark' ? '#b39ddb' : '#6a4fc2')
export const ENV_KIND: AdminKind = { label: '환경 변수', icon: mdiApplicationVariableOutline, color: envColor, def: { w: 560, h: 640 }, min: { w: 416, h: 320 } }
