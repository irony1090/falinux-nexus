import { useStore } from '@/common/util/useStore'
import { closeScriptEdit, scriptEditStore } from '../store/scriptEdit'
import { ScriptDialog } from './ScriptDialog'

// 스크립트 내용 편집 창 자리(앱에 한 벌, RootLayout)
export function ScriptEditHost() {
  const cur = useStore(scriptEditStore)
  return cur ? <ScriptDialog key={cur.node.id} node={cur.node} readOnly={cur.readOnly} onClose={closeScriptEdit} /> : null
}
