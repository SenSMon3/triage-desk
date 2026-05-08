<script setup lang="ts">
import { History } from 'lucide-vue-next'
import { action, label, t, timestamp } from './language.ts'
import type { Audit } from './types.ts'

defineProps<{ events: Audit[] }>()
</script>

<template>
  <section class="panel history">
    <h2><History :size="18"/> {{ t('Activity', '操作记录') }} <span>{{ events.length }}</span></h2>
    <ol>
      <li v-for="event in events.slice().reverse()" :key="event.version">
        <details>
          <summary>{{ action(event.action) }}</summary>
          <div class="log">
            <strong v-if="event.category && event.priority">
              {{ label(event.category) }} · {{ label(event.priority) }}
            </strong>
            <p v-if="event.detail">{{ event.detail }}</p>
            <q v-if="event.evidence">{{ event.evidence }}</q>
            <small>{{ t('Revision', '版本') }} {{ event.version }}</small>
          </div>
        </details>
        <div class="byline">{{ event.action === 'CREATED' && event.actor === 'Intake' ? t('Intake', '收件箱')
          : ['SUGGESTED', 'FAILED'].includes(event.action) && event.actor === 'Demo'
            ? t('Demo', '演示') : event.actor }} · {{ timestamp(event.at) }}</div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.history { padding: 21px 23px; }
h2 { font-size: 16px; }
h2 svg { color: var(--teal); }
h2 span { font-size: 11px; color: var(--muted); background: #f0f3f2; border-radius: 5px; padding: 2px 6px; }
ol { padding: 0; margin: 18px 0 0; list-style: none; }
li { position: relative; padding: 0 0 17px 19px; margin-left: 4px; border-left: 1px solid #d9e3df; font-size: 13px; }
li:last-child { border-left-color: transparent; padding-bottom: 0; }
li::before { content: ""; position: absolute; width: 8px; height: 8px; border-radius: 50%; background: #b8c8c2; left: -4.5px; top: 5px; box-shadow: 0 0 0 4px white; }
li:first-child::before { background: var(--teal); }
summary { cursor: pointer; font-weight: 700; list-style: none; }
summary::-webkit-details-marker { display: none; }
summary::after { content: "+"; float: right; color: var(--muted); }
details[open] summary::after { content: "−"; }
.log { background: #f5f8f7; margin: 7px 0; padding: 10px; border-radius: 8px; line-height: 1.55; }
p { margin: 3px 0; white-space: pre-wrap; }
small, .byline { display: block; font-size: 12px; color: var(--muted); margin-top: 4px; }
</style>
