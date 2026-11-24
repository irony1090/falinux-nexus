<script setup lang="ts">
import AuthTile from '@/feature/member/component/AuthTile.vue';
import CtOtpField from '@/feature/widget/component/CtOtpField.vue';
import { computed, ref, watch } from 'vue';
import { codeFailOf, resendVerify, verifySignup, type CodeLock } from '../api/email.api';
import { useCooldown } from '../hook/cooldown.hook';
import { useAuthStore } from '../store/auth.store';

// 이메일 인증번호 타일 — 가입 직후(signup)와 인증 전 로그인(login, 자동 발송 없음). 6칸이 차면 바로 확인, 맞으면 로그인(이동은 authGuard) → REF-email-pin.md
const props = defineProps<{ from: 'signup' | 'login'; identification: string; password: string; email: string }>();
const emit = defineEmits<{ back: []; done: [] }>();

const { refresh } = useAuthStore();
const { left, start } = useCooldown();
const pin = ref<InstanceType<typeof CtOtpField>>();
const code = ref('');
const busy = ref(false);
const sending = ref(false);
const bad = ref(false);
const lock = ref<CodeLock>();
const error = ref<string>();
const resent = ref(false);   // 새 번호 안내 줄(다음 확인 때 사라짐)
const fresh = ref(false);    // 이 화면에서 새 번호를 받은 적 있음 — 로그인 쪽 문구가 "가입할 때 보낸"에서 바뀜
watch(code, v => { if (v) { error.value = undefined; bad.value = false; } });

const note = computed(() => lock.value ? '' : props.from === 'login' && !fresh.value ? '없으면 [새 번호 받기]를 누르세요' : '30분 안에 입력');

const submit = () => {
    if (busy.value || lock.value || code.value.length < 6) return;
    busy.value = true;
    error.value = undefined;
    resent.value = false;
    verifySignup(props.identification, props.password, code.value)
    .then(() => { emit('done'); return refresh(); })
    .catch(err => {
        const fail = codeFailOf(err);
        error.value = err?.message || '인증하지 못했습니다';
        if (!fail.failed) return;
        code.value = '';
        lock.value = fail.lock;
        bad.value = !fail.lock;
        pin.value?.focus();
    })
    .finally(() => busy.value = false);
}

const resend = () => {
    sending.value = true;
    error.value = undefined;
    resendVerify(props.identification, props.password)
    .then(() => {
        code.value = '';
        lock.value = undefined;
        bad.value = false;
        resent.value = fresh.value = true;
        start();
        pin.value?.focus();
    })
    .catch(err => {
        error.value = err?.message || '새 번호를 보내지 못했습니다';
        if (codeFailOf(err).lock) lock.value = codeFailOf(err).lock;
    })
    .finally(() => sending.value = false);
}
</script>

<template>
<auth-tile title="이메일 인증" submit-label="확인" back :busy="busy" :off="!!lock || code.length < 6" @submit="submit" @back="emit('back')">
    <p v-if="from === 'signup'" class="mb-msg full"><b>{{ email }}</b>(으)로 인증번호 6자리를 보냈습니다. 입력하면 가입이 끝납니다.</p>
    <p v-else class="mb-msg full">{{ fresh ? '' : '가입할 때 ' }}<b>{{ email }}</b>(으)로 보낸 {{ fresh ? '새 ' : '' }}인증번호를 입력하세요.</p>
    <CtOtpField ref="pin" v-model="code" class="full" autofocus :error="bad" :disabled="!!lock" @finish="submit" />
    <p v-if="error" role="alert" class="mb-err full">{{ error }}</p>
    <p v-else-if="resent" role="status" class="mb-ok full">새 번호를 보냈습니다. 전에 받은 번호는 쓸 수 없습니다</p>
    <template #note>{{ note }}</template>
    <template #actions>
        <button type="button" class="mb-btn" :disabled="sending || left > 0 || lock === 'day'" @click="resend">{{ left > 0 ? `새 번호 (${left}초)` : '새 번호 받기' }}</button>
    </template>
</auth-tile>
</template>

<style scoped lang="scss">
.full { grid-column: 1 / -1; }
</style>
