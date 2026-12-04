import { mdiConsoleLine, mdiFileDocumentOutline, mdiFileMultipleOutline, mdiFlaskOutline, mdiFolderNetwork, mdiFormatListNumbered, mdiPackageVariant, mdiPackageVariantClosed } from '@mdi/js'
import { LIST_KEY, type AdminCardProps, type AdminKind, type AdminSpec } from '@/feature/admin/spec'
import { UpdBuildCard } from './component/UpdBuildCard'
import { UpdCommonCard } from './component/UpdCommonCard'
import { UpdDeviceCard } from './component/UpdDeviceCard'
import { UpdFilesCard } from './component/UpdFilesCard'
import { UpdList } from './component/UpdList'
import { UpdRunCard } from './component/UpdRunCard'
import { UpdStepsCard } from './component/UpdStepsCard'
import { UpdTextCard } from './component/UpdTextCard'
import { UpdTrialCard } from './component/UpdTrialCard'
import { isUpdKey, updKindOf, type UpdKind } from './util/updKey'

// 업데이트(/updater) 관리 탁자 약속(F7-3(업데이트 카드)). 키 = 옛 updGrid.util.ts 키 그대로(util/updKey.ts)

// 처음 크기: 로그·편집기(Run·Log, 시험, Script)만 높게(옛 2칸 높이), 나머지 1칸(REF-member-ui.md 화-10)
const ONE = { def: { w: 480, h: 432 }, min: { w: 368, h: 288 } }
const TALL = { def: { w: 480, h: 720 }, min: { w: 368, h: 432 } }

type Color = AdminKind['color']
const primary: Color = (t) => t.palette.primary.main
const LIST: AdminKind = { label: '목록', icon: mdiPackageVariant, color: primary, def: { w: 416, h: 640 }, min: { w: 320, h: 320 } }
const KINDS: Record<UpdKind, AdminKind> = {
  device: { label: '장비', icon: mdiFolderNetwork, color: (t) => t.palette.info.main, ...ONE },
  build: { label: '빌드', icon: mdiPackageVariant, color: primary, ...ONE },
  files: { label: 'Files', icon: mdiFileMultipleOutline, color: primary, ...ONE },
  steps: { label: 'steps.json', icon: mdiFormatListNumbered, color: primary, ...ONE },
  common: { label: '공용 묶음', icon: mdiPackageVariantClosed, color: (t) => t.color.share, ...ONE },
  text: { label: 'Script', icon: mdiFileDocumentOutline, color: primary, ...TALL },
  run: { label: 'Run · Log', icon: mdiConsoleLine, color: primary, ...TALL },
  trial: { label: '시험', icon: mdiFlaskOutline, color: primary, ...TALL },
}

const CARDS = {
  device: UpdDeviceCard, build: UpdBuildCard, files: UpdFilesCard, steps: UpdStepsCard,
  common: UpdCommonCard, text: UpdTextCard, run: UpdRunCard, trial: UpdTrialCard,
}

function UpdCard(props: AdminCardProps) {
  if (props.cardKey === LIST_KEY) return <UpdList {...props} />
  const Body = CARDS[updKindOf(props.cardKey)]
  return <Body {...props} />
}

export const updSpec: AdminSpec = {
  page: 'updater',
  title: '업데이트',
  keyOk: isUpdKey,
  kindOf: (k) => (k === LIST_KEY ? LIST : KINDS[updKindOf(k)]),
  Card: UpdCard,
}
