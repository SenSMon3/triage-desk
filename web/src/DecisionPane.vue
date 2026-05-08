<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, Check, CheckCheck, ChevronDown, ClipboardCheck, PenLine } from 'lucide-vue-next'
import { categories, priorities } from './types.ts'
import type { Category, Draft, Priority, Review, Ticket } from './types.ts'
import { label, priorityLabel, t } from './language.ts'

const props = defineProps<{
  ticket: Ticket, busy: string, stale: boolean, hasNext: boolean, reviewer: string
}>()
const emit = defineEmits<{ review: [decision: Review], next: [], preview: [draft: Draft] }>()
const category = ref<Category | ''>(props.ticket.suggestion?.category ?? '')
const priority = ref<Priority | ''>(props.ticket.suggestion?.priority ?? '')
watch([category, priority], () => emit('preview', {
  id: props.ticket.id, category: category.value, priority: priority.value,
}), { immediate: true })
const name = ref(props.reviewer)
const note = ref('')
const changed = computed(() => props.ticket.suggestion &&
  (props.ticket.suggestion.category !== category.value || props.ticket.suggestion.priority !== priority.value))

// Suggestion requests can finish after a reviewer has started a manual decision.
watch(() => props.ticket.suggestion, (next, previous) => {
  if (!next) return
  if (!category.value || category.value === previous?.category) category.value = next.category
  if (!priority.value || priority.value === previous?.priority) priority.value = next.priority
})

function save() {
  if (!category.value || !priority.value || !name.value.trim()) return
  emit('review', { category: category.value, priority: priority.value, reviewer: name.value.trim(), note: note.value.trim() })
}
</script>

<template>
  <section v-if="ticket.review" class="panel decision completed">
    <h2><CheckCheck :size="20"/> {{ t('Review complete', '已完成复核') }}</h2>
    <div class="final">
      <strong>{{ label(ticket.review.category) }}</strong>
      <span class="priority" :class="ticket.review.priority">{{ priorityLabel(ticket.review.priority) }}</span>
    </div>
    <p v-if="ticket.review.note" class="note">{{ ticket.review.note }}</p>
    <p>{{ t('Reviewed by', '复核人') }} <b>{{ ticket.review.reviewer }}</b></p>
    <button v-if="hasNext" class="primary" :disabled="!!busy" @click="$emit('next')">{{ t('Next open ticket', '下一张待处理工单') }} <ArrowRight :size="16"/></button>
    <p v-else>{{ t('All tickets reviewed.', '所有工单已复核。') }}</p>
  </section>
  <form v-else class="panel decision" @submit.prevent="save">
    <h2><ClipboardCheck :size="19"/> {{ t('Your decision', '人工复核') }}</h2>
    <label>{{ t('Category', '分类') }}
      <span class="select-box">
        <select v-model="category" required>
          <option value="" disabled>{{ t('Choose category', '请选择分类') }}</option>
          <option v-for="item in categories" :key="item" :value="item">{{ label(item) }}</option>
        </select>
        <ChevronDown :size="16"/>
      </span>
    </label>
    <fieldset>
      <legend>{{ t('Priority', '优先级') }}</legend>
      <div class="choices">
        <label v-for="level in priorities" :key="level" class="choice" :class="{ selected: priority === level }">
          <input v-model="priority" type="radio" name="priority" :value="level" required />
          <span class="priority" :class="level">{{ label(level) }}</span>
          <Check v-if="priority === level" :size="15"/>
        </label>
      </div>
    </fieldset>
    <label>{{ t('Reviewer', '复核人') }}
      <input v-model="name" type="text" maxlength="80" required :placeholder="t('Your name', '姓名')" autocomplete="off"/>
    </label>
    <label>{{ t('Note', '备注') }} <span class="optional">{{ t('Optional', '选填') }}</span>
      <textarea v-model="note" rows="2" maxlength="600" :placeholder="t('Add context for the team…', '补充说明，方便同事跟进…')"></textarea>
    </label>
    <button type="submit" class="primary" :disabled="!!busy || stale || !name.trim() || !category || !priority">
      <PenLine v-if="changed" :size="16"/><Check v-else :size="17"/>
      {{ busy === 'review' ? t('Saving…', '保存中…') : changed ? t('Save changes', '保存修改') : t('Confirm route', '确认分流') }}
    </button>
    <small>{{ changed ? t('The original suggestion stays in history.', '操作记录会保留原始建议。') : t('Confirming closes this review.', '确认后将结束本次复核。') }}</small>
  </form>
</template>

<style scoped>
.sample .decision {padding:19px;gap:12px}
.sample .choice {padding-block:7px}
.sample textarea {min-height:48px;padding-block:7px}
.decision { padding: 23px; display: grid; gap: 17px; }
h2 svg { color: var(--teal); }
label, legend { font-size: 13px; font-weight: 750; }
label { display: block; }
input, textarea, .select-box, .choices { margin-top: 7px; }
.select-box { display: block; position: relative; }
select { appearance: none; cursor: pointer; padding-right: 34px; }
.select-box svg { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); pointer-events: none; }
fieldset, legend { padding: 0; margin: 0; border: 0; min-width: 0; }
.choices { display: grid; gap: 7px; grid-template-columns: 1fr 1fr; }
.choice { display: flex; align-items: center; border-radius: 8px; border: 1px solid #d7e0dc; padding: 10px 11px; justify-content: space-between; position: relative; cursor: pointer; }
.choice input { width: 100%; height: 100%; position: absolute; inset: 0; opacity: 0; margin: 0; cursor: pointer; }
.choice:hover { border-color: #78ab9d; }
.choice.selected { box-shadow: inset 0 0 0 .5px var(--teal); border-color: var(--teal); background: #f0faf6; color: var(--teal); }
.choice:focus-within { outline: 3px solid #87beb4; }
.choice .priority { color: var(--ink); font-size: 13px; font-weight: 650; }
.optional { font-weight: 500; font-size: 12px; margin-left: 4px; color: var(--muted); }
small { text-align: center; color: var(--muted); margin-top: -8px; font-size: 12px; }
textarea { display: block; resize: vertical; min-height: 63px; }
.final { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.note { white-space: pre-wrap; }
p { font-size: 14px; margin: 0; line-height: 1.6; }
@media(max-width: 380px) { .decision { padding: 17px; } }
</style>
