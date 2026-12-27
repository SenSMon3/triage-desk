<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { t } from './language.ts'

const nav = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
const list = ref<HTMLElement>()
const open = ref(false)

function close() { open.value = false }
function dismiss(event: Event) {
  if (event.target instanceof Node && !nav.value?.contains(event.target)) close()
}
function navigate(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const key = event.key
  if (key === 'Escape' && open.value) {
    close()
    trigger.value?.focus()
    event.preventDefault()
    return
  }
  if (!list.value) return
  const links = Array.from(list.value.querySelectorAll('a'))
  if (event.target === trigger.value && (key === 'ArrowDown' || key === 'ArrowUp')) {
    event.preventDefault()
    open.value = true
    requestAnimationFrame(() => links.at(key === 'ArrowDown' ? 0 : -1)?.focus())
    return
  }
  const i = links.findIndex(link => link === event.target)
  if (i < 0) return
  const next: Record<string, number> = {
    ArrowDown: (i + 1) % links.length,
    ArrowUp: (i + links.length - 1) % links.length,
    Home: 0,
    End: links.length - 1,
  }
  const index = next[key]
  if (index !== undefined) {
    event.preventDefault()
    links[index]?.focus()
  }
}
onMounted(() => {
  document.addEventListener('click', dismiss)
  document.addEventListener('focusin', dismiss)
  window.addEventListener('pageshow', close)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', dismiss)
  document.removeEventListener('focusin', dismiss)
  window.removeEventListener('pageshow', close)
})
</script>

<template>
  <div class="demo-links" role="navigation" :aria-label="t('Demo navigation', '演示导航')" ref="nav" @keydown="navigate">
    <a class="demo-home" :href="'https://sensmon3.github.io/demos/' + t('', '?lang=zh')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg>
      {{ t('All demos', '返回合集') }}
    </a>
    <a id="open-chat" class="demo-home" :href="'./index.html' + t('', '?lang=zh')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19V7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8l-5 3zM8 9h8m-8 4h5"/></svg>
      {{ t('Chat', '客服对话') }}
    </a>
    <button type="button" class="demo-switch" aria-controls="demo-list" ref="trigger" :aria-expanded="open" @click="open = !open">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/></svg>
      {{ t('Switch demo', '切换项目') }}
      <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div id="demo-list" class="demo-list" ref="list" v-show="open">
      <a class="demo-item" :href="'https://sensmon3.github.io/model-ferry/' + t('', '?lang=zh')">
        <svg class="demo-glyph" style="background:#ffefd2;color:#70521b" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12V6h10v6M12 6V3M3 12l9-3 9 3-3 6H6zM2 21l4-1 4 1 4-1 4 1 4-1"/></svg>
        <span>Model Ferry<small>{{ t('LLM failover', '模型故障切换') }}</small></span>
      </a>
      <span class="demo-item" aria-current="page">
        <svg class="demo-glyph" style="background:#d9f4ea;color:#126552" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3zM3 6l9 7 9-7"/></svg>
        <span>Triage Desk<small>{{ t('AI ticket routing', 'AI 工单分流') }}</small></span>
        <svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>
      </span>
      <a class="demo-item" :href="'https://sensmon3.github.io/tool-receipts/' + t('', '?lang=zh')">
        <svg class="demo-glyph" style="background:#e1eaff;color:#204fc4" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6m-6 4h6m-6 4h3"/></svg>
        <span>Tool Receipts<small>{{ t('Safe retries', '重试时避免重复打印') }}</small></span>
      </a>
      <a class="demo-item" :href="'https://sensmon3.github.io/source-window/' + t('', '?lang=zh')">
        <svg class="demo-glyph" style="background:#e5eaff;color:#334cab" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 20H5V3h10l4 4v4M14 3v5h5M8 9h3M8 13h2M19 16a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0m-1 2 4 4"/></svg>
        <span>Source Window<small>{{ t('RAG citation checks', '核对 RAG 引用') }}</small></span>
      </a>
      <a class="demo-item" :href="'https://sensmon3.github.io/redis-inference-queue/' + t('', '?lang=zh')">
        <svg class="demo-glyph" style="background:#e7f3df;color:#286340" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7l10-4 10 4-10 4zM2 12l10 4 10-4M2 17l10 4 10-4"/></svg>
        <span>Redis Queue<small>{{ t('Worker recovery', '接手中断的任务') }}</small></span>
      </a>
      <a class="demo-item" :href="'https://sensmon3.github.io/batch-lane/' + t('', '?lang=zh')">
        <svg class="demo-glyph" style="background:#ece6ff;color:#5c419e" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/></svg>
        <span>Batch Lane<small>{{ t('Batched inference', '合并推理请求') }}</small></span>
      </a>
      <a class="demo-item" :href="'https://sensmon3.github.io/signal-yard/' + t('', '?lang=zh')">
        <svg class="demo-glyph" style="background:#ffe9cf;color:#954219" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18m0-9c8 0 13-3 13-8M5 16h13M15 13l3 3-3 3M15 5l3-2 2 3"/></svg>
        <span>Signal Yard<small>{{ t('Agent harness', '智能体调度') }}</small></span>
      </a>
      <a class="demo-item" :href="'https://sensmon3.github.io/demos/refund/' + t('', '?lang=zh')">
        <svg class="demo-glyph" style="background:#e6f5ef;color:#076853" viewBox="0 0 24 24"><path d="M3 8h14a4 4 0 0 1 0 8H9M8 3 3 8l5 5"/></svg>
        <span>{{ t('Refund lab', '退款实验') }}<small>{{ t('Change a policy mid-request', '回复还在排队时修改政策') }}</small></span>
      </a>
    </div>
  </div>
</template>

<style>
/* Demo gallery */
.demo-links {
  --tint: #e4f5ee;
  --paper-nav: #fff;
  --edge-nav: #d7e4df;
  --dim-nav: #526863;
  position: relative;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 15px;
  margin: 0 auto 0 10px;
  font: 600 14px/1.4 "Segoe UI", system-ui, sans-serif;
  letter-spacing: normal;
}
.demo-links::before { content: ""; width: 1px; height: 23px; background: var(--edge-nav) }
.demo-links svg {
  width: 17px;
  height: 17px;
  stroke: currentColor;
  stroke-width: 1.8;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
  flex: none;
}
.demo-links .demo-home, .demo-links .demo-switch {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 38px;
  padding: 0;
  color: inherit;
  font: inherit;
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 8px;
}
.demo-links .demo-switch { padding: 0 10px; border: 1px solid var(--edge-nav) }
.demo-links .chevron { width: 15px; height: 15px }
.demo-links .demo-switch[aria-expanded=true] .chevron { transform: rotate(180deg) }
.demo-links .demo-switch:hover, .demo-links .demo-switch[aria-expanded=true] { background: var(--tint) }
.demo-links .demo-home:hover { text-decoration: underline; text-underline-offset: 3px }
.demo-links .demo-list {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: min(320px, 92vw);
  max-height: calc(100vh - 84px);
  max-height: calc(100dvh - 84px);
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--paper-nav);
  border: 1px solid var(--edge-nav);
  border-radius: 15px;
  box-shadow: 0 13px 35px #101e3626, 0 2px 5px #101e360b;
  padding: 6px;
}
.demo-list[hidden] { display: none }
.demo-links .demo-item {
  display: flex;
  align-items: center;
  gap: 11px;
  min-height: 57px;
  padding: 8px 10px;
  color: inherit;
  border-radius: 10px;
  text-decoration: none;
  text-align: left;
}
.demo-links a.demo-item:is(:hover,:focus-visible) { background: var(--tint) }
.demo-links .demo-item[aria-current] { color: var(--dim-nav) }
.demo-links :is(a,button):focus-visible { outline: 2px solid #087461; outline-offset: 2px }
.demo-links .demo-item:focus-visible { outline-offset: -2px }
.demo-links .demo-glyph { box-sizing: border-box; width: 36px; height: 36px; padding: 7px; border-radius: 10px }
.demo-links small { display: block; color: var(--dim-nav); font: 400 13px/1.4 "Segoe UI", system-ui, sans-serif }
.demo-links .tick { margin-left: auto; width: 18px; height: 18px; stroke-width: 2.3 }
.demo-links #open-chat { color: #076853 }
@media (max-width: 1120px) {
  header .bar:has(.demo-links) { flex-wrap: wrap; padding-bottom: 10px; row-gap: 10px }
  .demo-links {
    order: -1;
    margin: 0;
    flex: 0 0 100%;
    justify-content: space-between;
    border-bottom: 1px solid var(--edge-nav);
    padding: 3px 0;
    font-size: 13px;
  }
  .demo-links::before { display: none }
  .demo-links .demo-home, .demo-links .demo-switch { min-height: 40px }
  .demo-links .demo-switch { border: none; padding: 0 5px }
  .demo-links .demo-list { width: min(100%, 335px); top: calc(100% + 3px) }
}
@media (max-width: 425px) {
  .demo-links { gap: 4px; font-size: 12px }
  .demo-links .demo-switch, .demo-links .demo-home { gap: 4px; padding: 0 }
  .demo-links .demo-switch .chevron { display: none }
}
@media (max-width: 359px) {
  .demo-links .demo-switch > svg:first-child { display: none }
}
</style>
