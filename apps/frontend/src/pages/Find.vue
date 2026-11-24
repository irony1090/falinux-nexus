<script setup lang="ts">
import AuthTile from '@/feature/member/component/AuthTile.vue';
import { findIdentification, requestPasswordReset, resetPassword } from '@/feature/user/api/email.api';
import { useCooldown } from '@/feature/user/hook/cooldown.hook';
import CtOtpField from '@/feature/widget/component/CtOtpField.vue';
import CtTextField from '@/feature/widget/component/CtTextField.vue';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

// 아이디·비밀번호 찾기 — 가입 때 인증한 이메일로만 보낸다(계정 유무와 상관없이 같은 안내). 재설정 = 번호 + 새 비밀번호 한 번에 → REF-email-pin.md
const router = useRouter();

const stage = ref<'email' | 'code' | 'done'>('email');
const email = ref('');
const busy = ref(false);
const msg = ref<{ text: string, err?: boolean }>();
watch(email, () => msg.value = undefined);

const send = (call: (email: string) => Promise<{ message: string }>) => {
    const v = email.value.trim();
    if (!v) { msg.value = { text: '이메일을 입력하세요', err: true }; return Promise.resolve(undefined); }
    busy.value = true;
    msg.value = undefined;
    return call(v)
    .catch(err => { msg.value = { text: err?.message || '요청에 실패했습니다', err: true }; return undefined; })
    .finally(() => busy.value = false);
}
const findId = () => send(findIdentification).then(r => { if (r) msg.value = { text: r.message }; });

// ---- 재설정 ----
const { left, start } = useCooldown();
const pin = ref<InstanceType<typeof CtOtpField>>();
const code = ref('');
const pw = ref('');
const pw2 = ref('');
const bad = ref(false);
const mismatch = computed(() => !!pw2.value && pw.value !== pw2.value);
watch([code, pw, pw2], () => { if (code.value) { bad.value = false; msg.value = undefined; } });

const requestCode = () => send(requestPasswordReset).then(r => {
    if (!r) return;
    stage.value = 'code';
    code.value = '';
    bad.value = false;
    start();
    pin.value?.focus();
});

const reset = () => {
    if (code.value.length < 6) { msg.value = { text: '인증번호 6자리를 입력하세요', err: true }; pin.value?.focus(); return; }
    if (!pw.value) { msg.value = { text: '새 비밀번호를 입력하세요', err: true }; return; }
    if (pw.value !== pw2.value) { msg.value = { text: '비밀번호 확인이 다릅니다', err: true }; return; }
    busy.value = true;
    msg.value = undefined;
    resetPassword(email.value.trim(), code.value, pw.value)
    .then(() => stage.value = 'done')
    .catch(err => {
        msg.value = { text: err?.message || '비밀번호를 바꾸지 못했습니다', err: true };
        if (err?.status !== 400) return;
        code.value = '';
        bad.value = true;
        pin.value?.focus();
    })
    .finally(() => busy.value = false);
}
</script>

<template>
<auth-tile v-if="stage === 'email'" title="아이디·비밀번호 찾기" submit-label="재설정 번호 받기" back :busy="busy" @submit="requestCode" @back="router.push('/login')">
    <label for="au-email" class="mb-lbl">이메일</label>
    <CtTextField id="au-email" v-model="email" size="sm" type="email" autocomplete="off" :disabled="busy"
        hint="가입 때 인증한 이메일로만 보냅니다" persistent-hint />
    <p v-if="msg" :role="msg.err ? 'alert' : 'status'" :class="msg.err ? 'mb-err' : 'mb-ok'" class="full">{{ msg.text }}</p>
    <template #actions>
        <button type="button" class="mb-btn" :disabled="busy" @click="findId">아이디 찾기</button>
    </template>
</auth-tile>
<auth-tile v-else-if="stage === 'code'" title="비밀번호 재설정" submit-label="바꾸기" back :busy="busy" @submit="reset" @back="router.push('/login')">
    <p class="mb-msg full" role="status"><b>{{ email.trim() }}</b>(이)가 등록된 이메일이면 인증번호를 보냈습니다.</p>
    <CtOtpField ref="pin" v-model="code" class="full" autofocus :error="bad" />
    <label for="au-pw" class="mb-lbl">새 비밀번호</label>
    <CtTextField id="au-pw" v-model="pw" size="sm" type="password" autocomplete="off" :disabled="busy" />
    <label for="au-pw2" class="mb-lbl">비밀번호 확인</label>
    <CtTextField id="au-pw2" v-model="pw2" size="sm" type="password" autocomplete="off" :disabled="busy" :error-messages="mismatch ? '비밀번호가 서로 다릅니다' : undefined" />
    <p v-if="msg" role="alert" class="mb-err full">{{ msg.text }}</p>
    <template #note>30분 안에 입력</template>
    <template #actions>
        <button type="button" class="mb-btn" :disabled="busy || left > 0" @click="requestCode">{{ left > 0 ? `새 번호 (${left}초)` : '새 번호 받기' }}</button>
    </template>
</auth-tile>
<auth-tile v-else title="비밀번호 재설정" submit-label="로그인으로" @submit="router.push('/login')">
    <p class="mb-msg full" role="status">비밀번호를 바꿨습니다. 로그인한 모든 기기에서 로그아웃했습니다. 새 비밀번호로 로그인해 주세요.</p>
</auth-tile>
</template>

<style scoped lang="scss">
.full { grid-column: 1 / -1; }
</style>
