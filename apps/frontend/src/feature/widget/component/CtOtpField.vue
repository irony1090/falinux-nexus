<script setup lang="ts">
import { nextTick, ref } from 'vue';
import { VOtpInput } from 'vuetify/components';

// 인증번호 6칸 — 실제 입력칸은 하나, 화면만 6칸(VOtpInput). 숫자만 받으므로 공백 섞인 붙여넣기도 됨. 모양 = styles/ct-field.scss, REF-email-pin.md 번호-Q7(입력칸)
withDefaults(defineProps<{ size?: 'md' | 'sm'; error?: boolean; disabled?: boolean; autofocus?: boolean }>(), { size: 'md' });
const model = defineModel<string>({ default: '' });
const emit = defineEmits<{ finish: [code: string] }>();

const otp = ref<InstanceType<typeof VOtpInput>>();
const focus = () => nextTick(() => otp.value?.focus());
defineExpose({ focus });

// 입력칸이 6칸을 덮고 있어 누른 칸을 직접 고른다(선택이 바뀌면 VOtpInput이 활성 칸을 맞춤)
const pick = (e: MouseEvent) => {
    const input = e.target as HTMLInputElement;
    if (!input.classList.contains('v-otp-input__input')) return;
    const cells = [...input.parentElement!.querySelectorAll('.v-field')];
    const past = cells.findIndex(c => e.clientX <= c.getBoundingClientRect().right);
    const at = Math.min(past < 0 ? cells.length - 1 : past, input.value.length);
    input.setSelectionRange(at, Math.min(at + 1, input.value.length));
}
</script>

<template>
<v-otp-input ref="otp" v-model="model" class="ct-otp" :class="`ct-otp--${size}`" variant="outlined" length="6" type="number" label="인증번호 6자리"
    :error="error" :disabled="disabled" :autofocus="autofocus" @finish="emit('finish', $event)" @click="pick" />
</template>
