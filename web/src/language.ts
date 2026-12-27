import { ref } from 'vue'
import { actionLabels, age, clock, label as english, statusLabels } from './presentation.ts'
import type { Action, Status, Summary, Ticket } from './types.ts'
import { unpackHandoff } from './handoff.ts'

export const zh = ref(false)
export const t = (en: string, cn: string) => zh.value ? cn : en
let demo = false
export let sampleHandoff: Ticket | undefined

function syncPage() {
  document.documentElement.lang = t('en', 'zh-CN')
  document.title = t('Triage Desk', 'Triage Desk · 工单分流')
}
export function initLanguage(isDemo: boolean) {
  demo = isDemo
  const handoff = isDemo && unpackHandoff(new URLSearchParams(location.search))
  if (handoff) {
    const cn = handoff.zh
    examples[cn.id] = [cn.title, cn.body, cn.suggestion?.evidence, cn.suggestion?.reason]
    sampleHandoff = handoff.en
  }
  zh.value = /^(?:zh(?:[-_]cn|[-_]hans)?|cn)$/i.test(new URLSearchParams(location.search).get('lang') || '')
  syncPage()
}

export function toggleLanguage() {
  zh.value = !zh.value
  syncPage()
  const url = new URL(location.href)
  url.searchParams.set('lang', t('en', 'zh'))
  try { history.replaceState(history.state, '', url.href) } catch { /* local HTML file */ }
}

const choices: Record<string, string> = {
  BILLING: '账务', ACCESS: '登录与权限', BUG: '产品故障', OTHER: '其他',
  LOW: '低', NORMAL: '普通', HIGH: '高', URGENT: '紧急',
}
const statuses = { NEW: '新工单', FAILED: '待重试', SUGGESTED: '待复核', REVIEWED: '已复核' }
const actions = { CREATED: '收到工单', SUGGESTED: '生成分流建议', FAILED: '建议生成失败',
  MANUAL: '人工分流', ACCEPTED: '已采纳建议', OVERRIDDEN: '已调整分流' }

export const label = (key: string) => t(english(key), choices[key] ?? key)
export const status = (key: Status) => t(statusLabels[key], statuses[key])
export const action = (key: Action) => t(actionLabels[key], actions[key])
export function priorityLabel(key: string) { return t(english(key) + ' priority', '优先级 · ' + label(key)) }
export function timestamp(time: string) {
  return zh.value ? new Date(time).toLocaleString('zh-CN', {
    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }) : clock(time)
}
export function since(time: string, now: number) {
  const short = age(time, now)
  return zh.value ? short.replace('now', '刚刚').replace('m',' 分钟前').replace('h',' 小时前').replace('d',' 天前') : short
}

// Only the bundled examples have translations. Keep API tickets, notes and user input verbatim.
const examples: Record<number, [string, string, string?, string?]> = {
  1048: ['同一份订阅扣了两次费',
    '你好，\n\n昨天我们把工作区升级成了年付。今天早上我看了下公司卡的账单，发现有两笔相同的 249 美元扣款，但只收到一张发票。\n\n能帮忙核对一下，把多扣的钱退回来吗？',
    '两笔相同的 249 美元扣款', '客户只买了一份订阅，却扣了两次费。请账务组核对并处理退款。'],
  1047: ['迁移后一直跳回登录页',
    '今天团队换了身份提供商。每个人确认登录后都会跳回登录页，整个团队都进不了工作区。',
    '整个团队都进不了工作区', '更换身份提供商后，全员登录受阻。'],
  1046: ['导出 CSV 时少了最后一行',
    '我导出的销售报表在 CSV 里少了最后一行。换了两个浏览器都能复现这个错误。', '错误'],
  1045: ['修改发票地址',
    '请帮我们修改下一张发票上的账单地址。工作区里哪里可以填新的税号？',
    '下一张发票上的账单地址', '客户要修改下期发票，目前使用不受影响。'],
  1044: ['手机上传图片会闪退',
    '每次在手机上传图片时，应用都会闪退，重新安装也没用。', '闪退'],
  1043: ['把项目转给其他团队',
    '我想把一个项目转给其他团队，可以保留以前的评论吗？', '我想把一个项目转给其他团队，可以保留以前的评论吗？'],
  1042: ['重置链接刚收到就过期了',
    '我刚才尝试重置密码，邮件一到就点了链接，但已经提示过期。',
    '重置密码', '客户没法用邮件里的链接重置密码。'],
  1041: ['补发上月发票',
    '可以发一份上个月的发票副本吗？我们报销要用。', '上个月的发票副本', '客户需要之前开过的发票。'],
}
const fixed: Record<string,string> = {
  'Ticket opened':'收到工单',
  'The model quote did not match the ticket. Retry or review manually.':'模型引用的内容和工单原文不符。可以重试或人工分流。',
  'No category keyword matched. Check the message before routing.':'没有匹配到分类关键词，请先阅读原文再分流。',
  'No payment issue. Send a copy during the next billing run.':'付款正常，下次出账时补发一份副本。',
  'This ticket has changed. Reload the latest version to continue.':'工单有更新，请重新加载后再继续。',
  'Could not reach Triage Desk. Check the service and reload.':'无法连接工单服务，请检查后重新加载。',
  'Request failed. Check the service and try again.':'请求失败，请检查服务后重试。',
  'Ticket not found.':'找不到这张工单。',
}
export const message = (s: string) => t(s, fixed[s] ?? s)
export function subject(item: Summary) {
  return demo && zh.value ? examples[item.id]?.[0] ?? item.title : item.title
}
export function searchTerms(item: Summary) {
  return [demo ? examples[item.id]?.[0] : '', statuses[item.status],
    choices[item.priority || ''], choices[item.category || '']]
}
export function displayTicket(ticket: Ticket): Ticket {
  if (!demo || !zh.value) return ticket
  const sample = examples[ticket.id]
  const evidence = sample?.[2] ?? ticket.suggestion?.evidence
  const reason = sample?.[3] ?? (ticket.suggestion?.reason.startsWith('A local demo rule matched')
    ? '本地规则匹配到“' + evidence + '”。' : message(ticket.suggestion?.reason ?? ''))
  return {
    ...ticket,
    title: sample?.[0] ?? ticket.title,
    body: sample?.[1] ?? ticket.body,
    suggestion: ticket.suggestion && {
      ...ticket.suggestion, evidence: evidence ?? ticket.suggestion.evidence, reason,
    },
    review: ticket.review && ticket.id === 1041
      ? { ...ticket.review, note: message(ticket.review.note) } : ticket.review,
    failure: ticket.failure && message(ticket.failure),
    events: ticket.events.map(event => {
      if (event.action === 'SUGGESTED') return { ...event, detail: reason, evidence: evidence ?? event.evidence }
      if (event.action === 'FAILED' || event.action === 'CREATED' || ticket.id === 1041)
        return { ...event, detail: message(event.detail) }
      return event
    }),
  }
}
