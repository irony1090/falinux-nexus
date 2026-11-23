<script setup lang="ts">
import AuthTile from '@/feature/member/component/AuthTile.vue';
import { resetPassword } from '@/feature/user/api/email.api';
import { useAuthStore } from '@/feature/user/store/auth.store';
import CtTextField from '@/feature/widget/component/CtTextField.vue';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// 메일 링크 `/reset?token=` — 새 비밀번호 설정. 성공하면 서버가 이 계정의 모든 기기를 로그아웃한다(로그인 여부와 상관없이 열림: meta.open) → REF-email.md
const { refresh } = useAuthStore();
const route = useRoute();
const router = useRouter();

const token = computed(() => typeof route.query.token === 'string' ? route.query.token : '');
const pw = ref('');
const pw2 = ref('');
const busy = ref(false);
const done = ref(false);
const error = ref<string>();
watch([pw, pw2], () => error.value = undefined);
const mismatch = computed(() => !!pw2.value && pw.value !== pw2.value);

const submit = () => {
    if (!pw.value) { error.value = '새 비밀번호를 입력하세요'; return; }
    if (pw.value !== pw2.value) { error.value = '비밀번호 확인이 다릅니다'; return; }
    busy.value = true;
    resetPassword(token.value, pw.value)
    .then(() => {
        done.value = true;
        void refresh();     // 이 기기도 끝났으면 로그아웃 상태로 맞춘다
    })
    .catch(err => error.value = err?.message || '비밀번호를 바꾸지 못했습니다')
    .finally(() => busy.value = false);
}
</script>

<template>
<auth-tile v-if="!token" title="비밀번호 재설정" submit-label="로그인으로" @submit="router.push('/login')">
    <p role="alert" class="mb-err full">재설정 링크가 올바르지 않습니다</p>
</auth-tile>
<auth-tile v-else-if="done" title="비밀번호 재설정" submit-label="로그인으로" @submit="router.push('/login')">
    <p class="mb-msg full" role="status">비밀번호를 바꿨습니다. 새 비밀번호로 로그인해 주세요</p>
</auth-tile>
<auth-tile v-else title="비밀번호 재설정" submit-label="바꾸기" back :busy="busy" @submit="submit" @back="router.push('/login')">
    <label for="au-pw" class="mb-lbl">새 비밀번호</label>
    <CtTextField id="au-pw" v-model="pw" size="sm" type="password" autocomplete="off" :disabled="busy" />
    <label for="au-pw2" class="mb-lbl">비밀번호 확인</label>
    <CtTextField id="au-pw2" v-model="pw2" size="sm" type="password" autocomplete="off" :disabled="busy" :error-messages="mismatch ? '비밀번호가 서로 다릅니다' : undefined" />
    <p v-if="error" role="alert" class="mb-err full">{{ error }}</p>
</auth-tile>
</template>

<style scoped lang="scss">
.full { grid-column: 1 / -1; }
</style>
