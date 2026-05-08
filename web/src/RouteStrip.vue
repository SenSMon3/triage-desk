<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { Pause, Play, RotateCcw } from 'lucide-vue-next'
import { label, t } from './language.ts'
import type { Draft, Ticket } from './types.ts'

const props = defineProps<{ ticket: Ticket, draft?: Draft }>()
const route = computed(() => props.ticket.review ??
  (props.draft?.id === props.ticket.id ? props.draft : props.ticket.suggestion))
const stage = computed(() => {
  if (props.ticket.review) return 'delivered'
  if (route.value?.category || route.value?.priority) return 'checking'
  return props.ticket.failure ? 'blocked' : 'arrived'
})
const modified = computed(() => route.value?.category !== props.ticket.suggestion?.category ||
  route.value?.priority !== props.ticket.suggestion?.priority)
const ink = computed(() => ({ URGENT:'#eb795f', HIGH:'#ffb84d', NORMAL:'#75afdc', LOW:'#8bb59d', '':'#dbdedb' })[route.value?.priority ?? ''])
const reason = computed(() => {
  if (stage.value === 'delivered') return t('Reviewed','已复核')
  if (stage.value === 'blocked') return t('Check the quote','引文未通过')
  if (stage.value === 'arrived') return t('Waiting for a route','待分流')
  return modified.value ? t('Unsaved','尚未保存') : t('Suggested','建议')
})
const summary = computed(() => [reason.value,route.value?.category && label(route.value.category),
  route.value?.priority && label(route.value.priority)].filter(Boolean).join(' · '))

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
const paused = ref(false)
const still = ref(reduce.matches)
const run = ref(0)
const replay = ref(false)
const motionText = computed(() => replay.value ? t('Replay','重播')
  : paused.value ? t('Play','播放') : t('Pause','暂停'))
function changeMotion() {
  if (replay.value) { replay.value = false; run.value++; paused.value = false }
  else paused.value = !paused.value
}
function preference() { still.value = reduce.matches }
onMounted(() => reduce.addEventListener('change', preference))
onUnmounted(() => reduce.removeEventListener('change', preference))
watch([() => props.ticket.id, () => props.ticket.version, () => route.value?.category,
  () => route.value?.priority], () => {
  run.value++
  replay.value = false
})
function focusDecision() {
  const el = document.querySelector<HTMLElement>(props.ticket.review ? '.history summary' : '.decision select')
  el?.focus({ preventScroll:true })
  el?.scrollIntoView({ block:'center', behavior: still.value ? 'instant' : 'smooth' })
}
</script>

<template>
  <figure class="sorter" :data-stage="stage">
    <div class="stations" aria-hidden="true">
      <span>{{ t('Inbox','收件箱') }}</span>
      <span>{{ stage==='blocked' ? t('Quote mismatch','引文不符') : t('Review','人工复核') }}</span>
      <span>{{ route?.category ? label(route.category) : t('Unassigned','待分配') }}</span>
    </div>
    <svg :key="run" :class="[stage, { paused, still }]" viewBox="0 0 430 97" aria-hidden="true" fill="none"
         stroke="#16423e" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17 79h395M38 85h65m223 0h54" stroke="#a1c7ba" stroke-width="1.5"/>
      <circle cx="210" cy="46" r="42" fill="#d2eee2" stroke="none"/>
      <path class="road" d="M77 49h103m64 0h100" stroke="#7aada0" stroke-dasharray="3 6"/>
      <path d="M135 42l7 7-7 7m141-14 7 7-7 7" stroke="#639e90"/>
      <g transform="translate(52 56)">
        <path d="M-24-11h48l11 19v14h-70V8Z" fill="#75bbaa"/>
        <path d="M-29 2h58l5 7h-68z" fill="#1f6c60"/>
        <path d="M-35 8h23l5 5H7l5-5h23v14h-70Z" fill="#fffcf2"/>
      </g>
      <g>
        <rect x="177" y="21" width="65" height="56" rx="9" fill="#64ae9b"/>
        <rect x="184" y="27" width="51" height="38" rx="5" fill="#fbfdf5"/>
        <path d="M195 36h19m-19 9h28m-28 9h24M204 71h12"/>
        <circle cx="230" cy="71" r="2.5" fill="#ffc552" stroke="none"/>
      </g>
      <g transform="translate(370 50)">
        <path d="M-32 17V-7q0-11 11-11h39q13 0 13 13v22Z" fill="#91ccb3"/>
        <path d="M-32 16V-7a11 11 0 0 1 22 0v23Z" fill="#fff7e2"/>
        <path d="M-33 16h65v6h-65Z" fill="#1e7f69"/>
        <path d="M-6 23v5h15v-5m-35-20h10"/>
        <path class="flag" d="M8-7v-28h16l-4 6 4 6H9" :fill="ink"/>
        <circle cx="8" cy="-7" r="3.5" :fill="ink"/>
      </g>
      <g v-if="stage==='delivered'" class="rays" stroke="#278e74">
        <path d="M337 23l-8-9m17 4-1-9m-17 23-10-3"/>
        <circle cx="315" cy="17" r="2" fill="#e9bc5a"/>
      </g>
      <g class="mail" @animationend.self="replay=true">
        <rect x="-22" y="-14" width="44" height="28" rx="4" fill="#ffc868"/>
        <path d="M-20-12 0 3 20-12M-20 12l13-12m14 0 13 12"/>
        <circle cx="0" cy="2" r="3" fill="#fffdee"/>
        <path v-if="stage==='delivered' || stage==='checking'" class="trail" stroke="#448b7f" stroke-width="1.6" d="M-28-6h-12m12 6h-19m19 6h-8"/>
      </g>
      <g v-if="stage==='checking'" class="lens">
        <circle cx="227" cy="44" r="15" stroke-width="3.3" fill="#fff7e0" fill-opacity=".47"/>
        <path d="M238 55l13 14" stroke-width="7"/><path d="M238 55l13 14" stroke="#64ae9b" stroke-width="3"/>
      </g>
      <g v-if="stage==='blocked' || stage==='delivered'" class="seal" :transform="stage==='blocked' ? 'translate(234 24)' : 'translate(397 32)'">
        <circle r="14" :fill="stage==='blocked' ? '#bc5140' : '#087461'"/>
        <path :d="stage==='blocked'?'M-5-5 5 5M-5 5 5-5':'M-7 0l5 5 9-10'" stroke-width="3" stroke="white"/>
      </g>
    </svg>
    <figcaption>
      <button v-if="!still" type="button" class="control" :aria-label="motionText+t(' animation','动画')" @click="changeMotion">
        <component :is="replay ? RotateCcw : paused ? Play : Pause" :size="14"/>{{ motionText }}
      </button>
      <span aria-live="polite">{{ summary }}</span>
      <button type="button" class="destination" @click="focusDecision">{{ ticket.review ? t('Activity','记录') : t('Review','复核') }} ↘</button>
    </figcaption>
  </figure>
</template>

<style scoped>
.sorter {
  grid-column:1/-1; margin:0; padding:12px 18px 8px; border-radius:15px; overflow:hidden; border:1px solid #bfded0;
  background:radial-gradient(#a4c6b666 1px,transparent 1px) center center/15px 15px,linear-gradient(110deg,#f5fdf8,#e5f4ec);
}
.stations {display:grid;grid-template-columns:1fr 2.1fr 1fr;text-align:center;max-width:620px;margin:auto;
  color:#264d46;font-weight:760;font-size:13px;letter-spacing:-.01em}
.stations span {overflow-wrap:anywhere}
.sorter > svg {max-width:620px}
.sorter figcaption {border-top:1px solid #c6e0d5;padding-top:5px;font-size:14px}
.sorter :is(button,.destination) {font-size:13px}
.flag {transform-origin:8px -7px;transform:rotate(-54deg)}
.delivered .flag {transform:rotate(0deg);animation:raise 1.7s ease-out}
.trail,.rays {opacity:0}
.delivered .rays {animation:shine 1.7s ease-out}
.delivered .trail {animation:streak 1.7s ease-in}
.checking .trail {animation:fly 4.6s ease-in-out infinite}
.checking .road {animation:route 4.6s linear infinite}
@keyframes raise {0%,62% {transform:rotate(-62deg)} 81% {transform:rotate(8deg)} 100% {transform:rotate(0)}}
@keyframes shine {0%,65%,100% {opacity:0} 76%,86% {opacity:1}}
@keyframes streak {0%,16%,68%,100% {opacity:0} 26%,51% {opacity:1}}
@keyframes fly {0%,15%,47%,100% {opacity:0} 24%,36% {opacity:1}}
@keyframes route {from {stroke-dashoffset:0} to {stroke-dashoffset:-36}}
svg { display:block; width:100%; max-width:450px; margin:auto }
figcaption,button { display:flex; align-items:center; justify-content:center; gap:6px }
figcaption { font-size:12px; font-weight:700; color:#365d56; text-align:center; gap:9px; justify-content:space-between; min-height:29px }
button { font-size:12px; color:var(--teal); padding:6px; min-height:32px; font-weight:750; border-radius:6px; white-space:nowrap }
button:hover { background:#dbefe7 }
.control svg { width:14px }
.mail { transform:translate(52px,46px); animation:arrive 4.6s ease-in-out infinite }
.checking .mail,.blocked .mail { transform:translate(202px,43px); animation-name:inspect }
.delivered .mail { transform:translate(358px,45px); animation:deliver 1.7s ease-in-out 1 forwards }
.lens { animation:scan 4.6s ease-in-out infinite }
.delivered .seal { animation:approved 1.7s ease-out }
.paused * { animation-play-state:paused !important }
.still * { animation:none !important }
@keyframes arrive { 0%,100% {transform:translate(52px,46px)} 48%{transform:translate(52px,30px) rotate(-6deg)} }
@keyframes inspect {
  0%,10% { transform:translate(52px,46px) }
  28% { transform:translate(108px,24px) rotate(-9deg) }
  48%,91% { transform:translate(202px,43px) }
  96% {transform:translate(202px,43px);opacity:0}
  97% {transform:translate(52px,46px);opacity:0}
}
@keyframes scan {
  0%,40%,96%,100% {opacity:0;transform:translate(-9px,-6px)}
  52%,87% {opacity:1;transform:translate(0,0)}
  72% {opacity:1;transform:translate(-20px,-7px)}
}
@keyframes deliver {
  0%,13% {transform:translate(202px,43px)}
  38% {transform:translate(275px,23px) rotate(8deg)}
  76%,100% {transform:translate(358px,45px)}
}
@keyframes approved { 0%,66% {opacity:0} 80%,100% {opacity:1} }
@media(max-width:460px) {
  .sorter {padding-inline:6px}
  .sorter figcaption,.sorter :is(button,.destination),.stations {font-size:11px}
  .stations {grid-template-columns:1fr 1.55fr 1fr}
  .sorter figcaption {gap:3px}
  figcaption,button {font-size:11px;gap:4px}
  button {padding-inline:3px}
  .control svg {display:none}
}
</style>
