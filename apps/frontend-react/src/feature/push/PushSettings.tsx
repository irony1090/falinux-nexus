import { Box, Typography } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { mdiShareVariant } from '@mdi/js'
import { useState } from 'react'
import { useStore } from '@/common/util/useStore'
import { CtGroup, CtSeg, type CtTone } from '@/components/Chaltteok'
import { MdiIcon } from '@/components/MdiIcon'
import { ErrorLine } from '@/feature/member/component/parts'
import { parseUserAgent } from '@/feature/member/util/userAgent'
import { cut, errText, LineSub, LineTitle, PushLine, PushSec, PushSwitch, useCopied } from './pushParts'
import { disablePushHere, enablePushHere, pushStore, reloadPushConfig, setPushOn, setZoneMute, type PushDeviceState } from './push.store'
import { deniedHint, zoneLine } from './push.util'

// 알림 설정(시안 ②·⑥): 이 브라우저 · 받을 알림(전체 + 구역마다) · 내 수신 공개키

type DeviceText = { text: string; hint?: string; label?: { text: string; tone: CtTone } }
const DEVICE_TEXT: Record<Exclude<PushDeviceState, 'on'>, DeviceText> = {
  off: { text: '이 브라우저로 알림을 받습니다', hint: '받기를 누르면 브라우저가 허용 여부를 묻습니다' },
  'needs-install': { text: '홈 화면에 추가해야 받을 수 있습니다', hint: '공유 버튼 → 홈 화면에 추가 → 설치한 앱에서 다시 엽니다', label: { text: '설치 필요', tone: 'warning' } },
  denied: { text: '이 브라우저에서 알림이 차단되어 있습니다', label: { text: '차단됨', tone: 'error' } },
  'no-server': { text: '서버에서 웹 푸시를 켜지 않았습니다', hint: '서버 설정(VAPID 키)이 있어야 이 브라우저로 받을 수 있습니다', label: { text: '쓸 수 없음', tone: 'txt' } },
  unsupported: { text: '이 브라우저는 웹 푸시를 지원하지 않습니다', hint: '최신 Chrome·Firefox·Safari(홈 화면 앱)에서 쓸 수 있습니다', label: { text: '쓸 수 없음', tone: 'txt' } },
}

export function PushSettings() {
  const { config, device, configFailed } = useStore(pushStore)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const { done, copy } = useCopied(setErr)

  // 스위치는 저장 중에도 disabled로 안 만듦(포커스를 잃음, FB3) — 겹친 누름은 여기서 버림
  // 받기는 이 안에서 await 앞에 다른 비동기 없이 바로 불러야 함(권한 창 — pushDevice.enableDevice)
  const run = (fn: () => Promise<unknown>, fallback: string) => {
    if (busy) return
    setErr('')
    setBusy(true)
    fn()
      .catch((e) => setErr(errText(e, fallback)))
      .finally(() => setBusy(false))
  }

  if (!config && configFailed)
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', minHeight: 46, pl: 1.5 }}>
        <Typography sx={{ flex: 1, minWidth: 0, fontSize: 12, color: 'error.main' }}>설정을 불러오지 못했습니다</Typography>
        <CtGroup edge="r" sx={{ height: 26 }}>
          <CtSeg data-act="push-config-retry" onClick={() => void reloadPushConfig()}>
            다시 시도
          </CtSeg>
        </CtGroup>
      </Box>
    )
  if (!config) return <Typography sx={{ p: 1.5, fontSize: 12, color: 'text.secondary' }}>불러오는 중…</Typography>
  const dev = device === 'on' ? null : device === 'denied' ? { ...DEVICE_TEXT.denied, hint: deniedHint(navigator.userAgent, navigator.platform, navigator.maxTouchPoints) } : DEVICE_TEXT[device]
  const zones = config.zones

  return (
    <Box data-push-settings="">
      {err && <ErrorLine sx={{ m: 1 }}>{err}</ErrorLine>}

      <PushSec>이 브라우저</PushSec>
      <PushLine
        data-push-device={device}
        end={
          <CtGroup edge="r" sx={{ height: 26 }}>
            {device === 'off' && (
              <CtSeg tone="primary" data-act="push-enable" disabled={busy} onClick={() => run(() => enablePushHere(), '알림을 켜지 못했습니다')}>
                받기
              </CtSeg>
            )}
            {device === 'on' && (
              <>
                <CtSeg tone="success" data-push-state="on">
                  받는 중
                </CtSeg>
                <CtSeg data-act="push-disable" disabled={busy} onClick={() => run(() => disablePushHere(), '알림을 끄지 못했습니다')}>
                  끄기
                </CtSeg>
              </>
            )}
            {dev?.label && (
              <CtSeg tone={dev.label.tone} data-push-state={device} sx={dev.label.tone === 'txt' ? { color: 'text.secondary' } : undefined}>
                {dev.label.text}
              </CtSeg>
            )}
          </CtGroup>
        }
      >
        <LineTitle>{dev ? dev.text : parseUserAgent(navigator.userAgent)}</LineTitle>
        <LineSub>{dev ? dev.hint : '이 브라우저로 알림이 옵니다'}</LineSub>
      </PushLine>

      <PushSec>받을 알림</PushSec>
      <PushLine
        end={
          <Box sx={{ flex: 'none', pr: 1.5, display: 'flex' }}>
            <PushSwitch data-push-on={config.pushOn ? 'on' : 'off'} on={config.pushOn} label="모든 알림 받기" onClick={() => run(() => setPushOn(!config.pushOn), '설정을 바꾸지 못했습니다')} />
          </Box>
        }
      >
        <LineTitle>모든 알림 받기</LineTitle>
        <LineSub>끄면 나에게 보내는 알림도 안 옵니다</LineSub>
      </PushLine>

      <LineSub sx={{ px: 1.5, pt: 1.25, pb: 0.5 }}>구역마다 — 그 구역 사람이 보내는 알림</LineSub>
      {!zones.length && <Typography sx={{ px: 1.5, py: 1.5, fontSize: 12, color: 'text.secondary' }}>든 구역이 없습니다</Typography>}
      {zones.map((z) => {
        const on = !z.muted
        return (
          <PushLine
            key={z.id}
            data-push-zone={z.id}
            data-muted={z.muted ? '' : undefined}
            sx={config.pushOn ? undefined : { opacity: 0.5, pointerEvents: 'none' }}
            end={
              <Box sx={{ flex: 'none', pr: 1.5, display: 'flex' }}>
                <PushSwitch on={on} disabled={!config.pushOn} label={`${z.name} 구역 알림`} onClick={() => run(() => setZoneMute(z.id, on), '구역 설정을 바꾸지 못했습니다')} />
              </Box>
            }
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
              <Box component="span" sx={(t) => ({ display: 'flex', color: t.color.share })}>
                <MdiIcon path={mdiShareVariant} size={14} />
              </Box>
              <LineTitle sx={{ minWidth: 0 }}>{z.name}</LineTitle>
            </Box>
            <LineSub sx={cut}>{zoneLine(z)}</LineSub>
          </PushLine>
        )
      })}

      <PushSec>내 수신 공개키</PushSec>
      <PushLine
        end={
          <CtGroup edge="r" sx={{ height: 26 }}>
            <CtSeg data-act="push-key-copy" onClick={() => copy('key', config.pushKey)}>
              {done === 'key' ? '복사됨' : '복사'}
            </CtSeg>
          </CtGroup>
        }
      >
        <Box
          data-push-key={config.pushKey}
          title={config.pushKey}
          sx={(t) => ({ ...cut, fontFamily: t.mono, fontSize: 12, px: 1, py: 0.5, borderRadius: '999px', bgcolor: alpha(t.palette.text.primary, 0.06) })}
        >
          {config.pushKey}
        </Box>
        <LineSub sx={{ pt: 0.5 }}>비밀 아님 — 같은 구역 사람에게 알려 주면 나에게 보낼 수 있습니다</LineSub>
      </PushLine>
    </Box>
  )
}
