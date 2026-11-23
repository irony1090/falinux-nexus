<script setup lang="ts">
import AuthTile from '@/feature/member/component/AuthTile.vue';
import { findIdentification, requestPasswordReset } from '@/feature/user/api/email.api';
import CtTextField from '@/feature/widget/component/CtTextField.vue';
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';

// 아이디·비밀번호 찾기 — 가입 때 인증한 이메일로만 보낸다(계정 유무와 상관없이 같은 안내) → REF-email.md
const router = useRouter();

const email = ref('');
const busy = ref(false);
const msg = ref<{ text: string, err?: boolean }>();
watch(email, () => msg.value = undefined);

const send = (call: (email: string) => Promise<{ message: string }>) => {
    const v = email.value.trim();
    if (!v) { msg.value = { text: '이메일을 입력하세요', err: true }; return; }
    busy.value = true;
    msg.value = undefined;
    call(v)
    .then(r => msg.value = { text: r.message })
    .catch(err => msg.value = { text: err?.message || '요청에 실패했습니다', err: true })
    .finally(() => busy.value = false);
}
</script>

<template>
<auth-tile title="아이디·비밀번호 찾기" submit-label="비밀번호 재설정 메일" back :busy="busy" @submit="send(requestPasswordReset)" @back="router.push('/login')">
    <label for="au-email" class="mb-lbl">이메일</label>
    <CtTextField id="au-email" v-model="email" size="sm" type="email" autocomplete="off" :disabled="busy"
        hint="가입 때 인증한 이메일로만 보냅니다" persistent-hint />
    <p v-if="msg" :role="msg.err ? 'alert' : 'status'" :class="msg.err ? 'mb-err' : 'mb-ok'" class="full">{{ msg.text }}</p>
    <template #actions>
        <button type="button" class="mb-btn" :disabled="busy" @click="send(findIdentification)">아이디 찾기</button>
    </template>
</auth-tile>
</template>

<style scoped lang="scss">
.full { grid-column: 1 / -1; }
</style>
