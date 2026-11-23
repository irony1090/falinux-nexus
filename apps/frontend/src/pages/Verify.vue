<script setup lang="ts">
import AuthTile from '@/feature/member/component/AuthTile.vue';
import { verifyEmail } from '@/feature/user/api/email.api';
import { useAuthStore } from '@/feature/user/store/auth.store';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// 메일 링크 `/verify?token=` — 가입 인증이면 로그인 안내, 이메일 변경 인증이면 로그인 중인 화면의 계정 정보를 새로 읽는다(로그인 여부와 상관없이 열림: meta.open) → REF-email.md
const { auth, refresh } = useAuthStore();
const route = useRoute();
const router = useRouter();

const state = ref<'checking' | 'ok' | 'error'>('checking');
const signup = ref(false);
const error = ref<string>();
const token = computed(() => typeof route.query.token === 'string' ? route.query.token : '');

// 링크 토큰은 한 번만 쓸 수 있다 — 두 번 부르면 두 번째가 만료로 보인다
let called = false;
onMounted(() => {
    if (called) return;
    called = true;
    if (!token.value) { error.value = '인증 링크가 올바르지 않습니다'; state.value = 'error'; return; }
    verifyEmail(token.value)
    .then(r => {
        signup.value = r.signup;
        state.value = 'ok';
        if (!r.signup && auth.value) void refresh();
    })
    .catch(err => { error.value = err?.message || '인증하지 못했습니다'; state.value = 'error'; });
});

const toLogin = computed(() => !auth.value && (state.value === 'error' || signup.value));
const label = computed(() => state.value === 'checking' ? '확인 중' : toLogin.value ? '로그인으로' : '확인');
const go = () => router.push(toLogin.value ? '/login' : '/');
</script>

<template>
<auth-tile title="이메일 인증" :submit-label="label" :busy="state === 'checking'" @submit="go">
    <p v-if="state === 'checking'" class="mb-msg full" role="status">인증하는 중입니다…</p>
    <p v-else-if="state === 'ok'" class="mb-msg full" role="status">{{ signup ? '가입이 끝났습니다. 로그인해 주세요' : '이메일 주소가 등록되었습니다' }}</p>
    <p v-else role="alert" class="mb-err full">{{ error }}</p>
</auth-tile>
</template>

<style scoped lang="scss">
.full { grid-column: 1 / -1; }
</style>
