import { onBeforeUnmount, readonly, ref } from 'vue'

// 남은 초 세기("새 번호 (52초)") — 서버의 재발송 간격과 같은 60초
export const RESEND_SEC = 60

export const useCooldown = () => {
    const left = ref(0)
    let timer: ReturnType<typeof setInterval> | undefined
    let until = 0

    const stop = () => { clearInterval(timer); left.value = 0 }
    // 화면이 꺼졌다 켜져도 맞게 — 횟수가 아니라 끝나는 시각으로 잰다
    const tick = () => {
        left.value = Math.max(0, Math.ceil((until - Date.now()) / 1000))
        if (!left.value) stop()
    }
    const start = (sec = RESEND_SEC) => {
        stop()
        until = Date.now() + sec * 1000
        tick()
        timer = setInterval(tick, 500)
    }
    onBeforeUnmount(stop)
    return { left: readonly(left), start, stop }
}
