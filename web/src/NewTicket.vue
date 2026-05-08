<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { message, t } from './language.ts'
import { Plus, X } from 'lucide-vue-next'
import type { Intake } from './types.ts'

defineProps<{ demo: boolean, busy: boolean, failure: string }>()
defineEmits<{ close: [], create: [input: Intake] }>()
const modal = ref<HTMLDialogElement>()
const title = ref('')
const body = ref('')
onMounted(() => modal.value?.showModal())
</script>

<template>
  <dialog ref="modal" aria-labelledby="intake-title" @cancel.prevent="!busy && $emit('close')">
    <form @submit.prevent="$emit('create', { title: title.trim(), body: body.trim() })">
      <div class="row">
        <h2 id="intake-title">{{ t('New ticket', '新建工单') }}</h2>
        <button type="button" class="icon" :aria-label="t('Close', '关闭')" :disabled="busy" @click="$emit('close')"><X :size="18"/></button>
      </div>
      <p>{{ demo ? t('Sample data only. Changes disappear on reload.', '演示用工单只保留在当前页面，刷新后重置。') : t('You choose when to request a suggestion.', '工单创建后，可手动请求分流建议。') }}</p>
      <label>{{ t('Subject', '标题') }}
        <input v-model="title" maxlength="150" :placeholder="t('Summarize the issue', '一句话概括问题')" autofocus required/>
      </label>
      <label>{{ t('Message', '正文') }}
        <textarea v-model="body" maxlength="8000" rows="6" :placeholder="t('Paste the customer’s message here…', '粘贴客户的原话…')" required></textarea>
      </label>
      <p v-if="failure" role="alert">{{ message(failure) }}</p>
      <button type="submit" class="primary" :disabled="busy || !title.trim() || !body.trim()">
        <Plus :size="17"/>{{ busy ? t('Creating…', '创建中…') : t('Create ticket', '创建工单') }}
      </button>
    </form>
  </dialog>
</template>

<style scoped>
dialog { width: min(510px, calc(100% - 26px)); padding: 0; border: 0; border-radius: 18px; color: var(--ink); box-shadow: 0 22px 90px #0b2d2940; }
dialog::backdrop { background: #132a2b70; backdrop-filter: blur(4px); }
form { display: grid; gap: 20px; padding: clamp(18px, 3vw, 30px); }
h2 { font-size: 22px; }
p { font-size: 14px; margin: -12px 0 0; color: var(--muted); }
label { font-size: 14px; font-weight: 700; }
input, textarea { margin-top: 8px; }
textarea { display: block; resize: vertical; }
[role=alert] { color: #a23923; }
</style>
