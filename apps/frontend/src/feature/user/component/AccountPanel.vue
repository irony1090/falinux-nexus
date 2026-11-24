<script setup lang="ts">
import { useAppDialog } from '@/feature/layout/store/appDialog.store';
import { agoText, parseUserAgent } from '@/feature/node/util/presenceView.util';
import CtTextField from '@/feature/widget/component/CtTextField.vue';
import CtOtpField from '@/feature/widget/component/CtOtpField.vue';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { VIcon } from 'vuetify/components';
import { changeNickname, changePassword, endAllLogins, endLogin, listLogins, type LoginResponse } from '../api/account.api';
import { cancelChangeEmail, changeEmail, codeFailOf, verifyChangedEmail, type CodeLock } from '../api/email.api';
import { useAvailable } from '../hook/available.hook';
import { useAuthStore } from '../store/auth.store';

// 설정 창 계정 탭 — 닉네임 · 이메일 · 비밀번호 · 로그인한 기기 → REF-account.md 세션-5(설정 화면), 이메일 = REF-email-pin.md
const { auth, refresh, ended } = useAuthStore();
const { open: dialogOpen, openDialog } = useAppDialog();

// ---- 닉네임 ----
const nick = ref(auth.value?.nickname ?? '');
const nickCheck = useAvailable('nickname', nick, v => v.toLowerCase() === (auth.value?.nickname ?? '').toLowerCase());
const nickBusy = ref(false);
const nickMsg = ref<{ text: string, err?: boolean }>();
const nickChanged = computed(() => nick.value.trim() !== '' && nick.value.trim() !== auth.value?.nickname);
const nickOff = computed(() => nickBusy.value || !nickChanged.value || nickCheck.state.value === 'bad' || nickCheck.state.value === 'checking');
const nickHint = computed(() => nickMsg.value?.text
    ?? (nickCheck.state.value === 'bad' ? nickCheck.message.value : nickCheck.state.value === 'checking' ? '확인 중…' : nickCheck.state.value === 'ok' ? '쓸 수 있는 닉네임입니다' : '화면에 이름으로 보입니다'));
const nickErr = computed(() => nickMsg.value ? !!nickMsg.value.err : nickCheck.state.value === 'bad');
watch(nick, () => nickMsg.value = undefined);
const saveNick = () => {
    if (nickOff.value) return;
    nickBusy.value = true;
    changeNickname(nick.value.trim())
    .then(() => refresh())
    .then(() => nickMsg.value = { text: '바꿨습니다' })
    .catch(err => nickMsg.value = { text: err?.message || '바꾸지 못했습니다', err: true })
    .finally(() => nickBusy.value = false);
}

// ---- 이메일 ----
// 인증 전 주소(첫 관리자)는 미리 채워 한 번에 보낸다. 받은 번호를 아래 줄에 입력해야 바뀐다(6칸이 차면 바로 확인)
const mail = ref(auth.value?.email && !auth.value.emailVerified ? auth.value.email : '');
const mailCheck = useAvailable('email', mail, v => v.toLowerCase() === (auth.value?.email ?? '').toLowerCase());
const mailBusy = ref(false);
const mailMsg = ref<{ text: string, err?: boolean, ok?: boolean }>();
const pinTo = ref<string>();     // 번호를 보낸 주소 — 값이 있으면 번호 줄
const pin = ref<InstanceType<typeof CtOtpField>>();
const pinCode = ref('');
const pinBusy = ref(false);
const pinBad = ref(false);
const pinLock = ref<CodeLock>();
const pinErr = ref<string>();
watch(pinCode, v => { if (v) { pinErr.value = undefined; pinBad.value = false; } });
const sameAsPin = computed(() => !!pinTo.value && mail.value.trim().toLowerCase() === pinTo.value.toLowerCase());
const mailTodo = computed(() => {
    const v = mail.value.trim();
    return v !== '' && (v.toLowerCase() !== (auth.value?.email ?? '').toLowerCase() || !auth.value?.emailVerified);
});
const mailOff = computed(() => mailBusy.value || pinBusy.value || pinLock.value === 'day' || (sameAsPin.value && !pinLock.value) || !mailTodo.value || mailCheck.state.value === 'bad' || mailCheck.state.value === 'checking');
const mailHint = computed(() => mailMsg.value?.text
    ?? (sameAsPin.value ? '번호를 입력해야 바뀝니다' : undefined)
    ?? (mailCheck.state.value === 'bad' ? mailCheck.message.value : mailCheck.state.value === 'checking' ? '확인 중…' : mailCheck.state.value === 'ok' ? '쓸 수 있는 이메일입니다' : '새 주소로 인증번호를 보냅니다'));
const mailErr = computed(() => mailMsg.value ? !!mailMsg.value.err : !sameAsPin.value && mailCheck.state.value === 'bad');
watch(mail, () => mailMsg.value = undefined);
const saveMail = () => {
    if (mailOff.value) return;
    mailBusy.value = true;
    mailMsg.value = undefined;
    const to = mail.value.trim();
    changeEmail(to)
    .then(() => {
        closePin();
        pinTo.value = to;
        pin.value?.focus();
    })
    .catch(err => {
        mailMsg.value = { text: err?.message || '인증번호를 보내지 못했습니다', err: true };
        if (pinTo.value && codeFailOf(err).lock) pinLock.value = codeFailOf(err).lock;
    })
    .finally(() => mailBusy.value = false);
}
const closePin = () => {
    pinTo.value = pinLock.value = pinErr.value = undefined;
    pinCode.value = '';
    pinBad.value = false;
}
const submitPin = () => {
    if (pinBusy.value || pinLock.value) return;
    pinBusy.value = true;
    const first = !auth.value?.emailVerified;
    verifyChangedEmail(pinCode.value)
    .then(() => refresh())
    .then(async () => {
        closePin();
        mail.value = '';
        await nextTick();   // mail watch가 문구를 지운 뒤에
        mailMsg.value = { text: first ? '이메일을 등록했습니다' : '이메일을 바꿨습니다', ok: true };
    })
    .catch(err => {
        const fail = codeFailOf(err);
        pinErr.value = err?.message || '확인하지 못했습니다';
        if (!fail.failed) return;
        pinCode.value = '';
        pinLock.value = fail.lock;
        pinBad.value = !fail.lock;
        pin.value?.focus();
    })
    .finally(() => pinBusy.value = false);
}
const cancelPin = () => {
    pinBusy.value = true;
    cancelChangeEmail()
    .then(closePin)
    .catch(err => pinErr.value = err?.message || '취소하지 못했습니다')
    .finally(() => pinBusy.value = false);
}

// ---- 비밀번호 ----
const cur = ref('');
const next = ref('');
const next2 = ref('');
const pwBusy = ref(false);
const pwMsg = ref<{ text: string, err?: boolean }>();
const mismatch = computed(() => !!next2.value && next.value !== next2.value);
watch([cur, next, next2], () => pwMsg.value = undefined);
const savePw = () => {
    if (!cur.value || !next.value) { pwMsg.value = { text: '현재 비밀번호와 새 비밀번호를 입력하세요', err: true }; return; }
    if (next.value !== next2.value) { pwMsg.value = { text: '새 비밀번호 확인이 다릅니다', err: true }; return; }
    pwBusy.value = true;
    changePassword(cur.value, next.value)
    .then(() => {
        cur.value = next.value = next2.value = '';
        pwMsg.value = { text: '바꿨습니다 · 다른 기기는 로그아웃했습니다' };
        void loadLogins();
    })
    .catch(err => pwMsg.value = { text: err?.message || '바꾸지 못했습니다', err: true })
    .finally(() => pwBusy.value = false);
}

// ---- 로그인한 기기 ----
const logins = ref<LoginResponse[]>([]);
const loginErr = ref<string>();
const loginBusy = ref(false);
// 지금 기기 먼저, 나머지는 서버 순서(최근 로그인 먼저)
const sorted = computed(() => [...logins.value].sort((a, b) => Number(b.current) - Number(a.current)));
const loadLogins = () => listLogins()
    .then(items => { logins.value = items; loginErr.value = undefined; })
    .catch(err => loginErr.value = err?.message || '기기 목록을 불러오지 못했습니다');
onMounted(loadLogins);

const loginSub = (l: LoginResponse) => [
    l.current && '지금 기기',
    l.online ? '접속 중' : `마지막 활동 ${agoText(l.lastSeenAt)}`,
    `로그인 ${agoText(l.createdAt)}`,
].filter(Boolean).join(' · ');

const logoutOne = (l: LoginResponse) => {
    loginBusy.value = true;
    endLogin(l.key)
    .then(r => r.current ? ended() : loadLogins())
    .catch(err => { loginErr.value = err?.message || '로그아웃하지 못했습니다'; void loadLogins(); })
    .finally(() => loginBusy.value = false);
}

const logoutAll = () => openDialog({
    type: 'warning',
    title: '모든 기기에서 로그아웃',
    content: ['이 기기를 포함해 로그인한 모든 기기에서 로그아웃합니다.', '실행 중인 process는 그대로 남습니다.'],
    buttons: [
        { view: '취소', type: 'info', bindButton: 'Escape', action: () => dialogOpen.value = false },
        { view: '모두 로그아웃', type: 'warning', action: () => {
            dialogOpen.value = false;
            loginBusy.value = true;
            endAllLogins()
            .then(() => ended())
            .catch(err => loginErr.value = err?.message || '로그아웃하지 못했습니다')
            .finally(() => loginBusy.value = false);
        } },
    ],
});
</script>

<template>
<div class="AccountPanel">
    <p class="sec">닉네임<span class="sub">아이디 {{ auth?.identification }}</span></p>
    <form class="row" novalidate @submit.prevent="saveNick">
        <div class="lb">
            <CtTextField v-model="nick" size="sm" autocomplete="nickname" aria-label="닉네임" :disabled="nickBusy" />
            <span class="hint" :class="{ err: nickErr }">{{ nickHint }}</span>
        </div>
        <span class="ct-grp ct-grp--r pick">
            <button type="submit" class="ct-seg ct-seg--primary" :disabled="nickOff">변경</button>
        </span>
    </form>

    <p class="sec">이메일<span class="sub">아이디·비밀번호 찾기에 씁니다</span></p>
    <div class="row">
        <div class="lb">
            <span class="name">
                <v-icon v-if="auth?.email" size="14" :icon="auth.emailVerified ? 'mdi-check-circle' : 'mdi-circle-outline'" :color="auth.emailVerified ? 'success' : undefined" class="dot" />{{ auth?.email || '등록된 이메일 없음' }}
            </span>
            <span v-if="auth?.email" class="hint">{{ auth.emailVerified ? '인증됨' : '인증 전' }}</span>
        </div>
    </div>
    <form class="row" novalidate @submit.prevent="saveMail">
        <div class="lb">
            <CtTextField v-model="mail" size="sm" type="email" autocomplete="off" placeholder="새 이메일" aria-label="새 이메일" :disabled="mailBusy" />
            <span class="hint" :class="{ err: mailErr, ok: mailMsg?.ok }" role="status">{{ mailHint }}</span>
        </div>
        <span class="ct-grp ct-grp--r pick">
            <button type="submit" class="ct-seg ct-seg--primary" :disabled="mailOff">인증번호 받기</button>
        </span>
    </form>
    <div v-if="pinTo" class="row top">
        <div class="lb pin">
            <CtOtpField ref="pin" v-model="pinCode" size="sm" autofocus :error="pinBad" :disabled="!!pinLock" @finish="submitPin" />
            <span v-if="pinErr" class="hint err" role="alert">{{ pinErr }}</span>
            <span v-else class="hint mail" role="status">{{ pinTo }}(으)로 보냈습니다 · 30분 동안 쓸 수 있습니다</span>
        </div>
        <span class="ct-grp ct-grp--r pick">
            <button type="button" class="ct-seg" :disabled="pinBusy" @click="cancelPin">취소</button>
        </span>
    </div>

    <p class="sec">비밀번호<span class="sub">바꾸면 다른 기기는 로그아웃</span></p>
    <form class="row top" novalidate @submit.prevent="savePw">
        <div class="lb fields">
            <CtTextField v-model="cur" size="sm" type="password" autocomplete="off" placeholder="현재 비밀번호" aria-label="현재 비밀번호" :disabled="pwBusy" />
            <CtTextField v-model="next" size="sm" type="password" autocomplete="off" placeholder="새 비밀번호" aria-label="새 비밀번호" :disabled="pwBusy" />
            <CtTextField v-model="next2" size="sm" type="password" autocomplete="off" placeholder="새 비밀번호 확인" aria-label="새 비밀번호 확인" :disabled="pwBusy"
                :error-messages="mismatch ? '새 비밀번호가 서로 다릅니다' : undefined" />
            <span v-if="pwMsg" class="hint" :class="{ err: pwMsg.err }" role="status">{{ pwMsg.text }}</span>
        </div>
        <span class="ct-grp ct-grp--r pick">
            <button type="submit" class="ct-seg ct-seg--primary" :disabled="pwBusy">변경</button>
        </span>
    </form>

    <p class="sec">로그인한 기기<span class="sub">{{ logins.length }}대</span></p>
    <p v-if="loginErr" class="row hint err">{{ loginErr }}</p>
    <div v-for="l in sorted" :key="l.key" class="row">
        <div class="lb">
            <span class="name"><v-icon size="14" :icon="l.online ? 'mdi-circle' : 'mdi-circle-outline'" :color="l.online ? 'success' : undefined" class="dot" />{{ parseUserAgent(l.userAgent) }}</span>
            <span class="hint">{{ loginSub(l) }}</span>
        </div>
        <span v-if="!l.current" class="ct-grp ct-grp--r pick">
            <button type="button" class="ct-seg" :disabled="loginBusy" @click="logoutOne(l)">로그아웃</button>
        </span>
    </div>
    <div class="row">
        <div class="lb"><span class="hint">이 기기를 포함해 전부 로그아웃합니다</span></div>
        <span class="ct-grp ct-grp--r pick">
            <button type="button" class="ct-seg ct-seg--error" :disabled="loginBusy" @click="logoutAll">모든 기기에서 로그아웃</button>
        </span>
    </div>
</div>
</template>

<style scoped lang="scss">
// SettingsDialog와 같은 여백 — 왼쪽 16px, 오른쪽 0(버튼 묶음이 창 벽에 붙게)
.sec {
    margin: vars.$spacing-md 0 vars.$spacing-sm;
    padding: 0 vars.$spacing-xl;
    @include vars.font('label-medium');
    font-weight: vars.$weight-lg;
    opacity: 0.6;
    > .sub { margin-left: vars.$spacing-sm; font-weight: vars.$weight-md; }
}
.row {
    display: flex;
    align-items: center;
    gap: vars.$spacing-xl;
    margin: 0;
    padding: vars.$spacing-sm 0 vars.$spacing-md vars.$spacing-xl;
    &.top { align-items: flex-start; }
}
.lb {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
}
.fields { gap: vars.$spacing-sm; }
.pin { gap: 6px; }
.name { @include vars.font('body-medium'); font-weight: vars.$weight-md; display: flex; align-items: center; gap: 6px; }
.dot { opacity: 0.8; }
.hint { @include vars.font('body-small'); opacity: 0.7; &.err { color: rgb(var(--v-theme-error)); opacity: 1; } &.ok { color: rgb(var(--v-theme-success)); opacity: 1; } &.mail { overflow-wrap: anywhere; } }
.pick { height: 32px; flex: none; }
</style>
