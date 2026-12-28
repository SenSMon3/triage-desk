import { icon } from './art.js'

export function esc(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

export function decimal(cents) {
  return Math.trunc(cents / 100) + '.' + String(cents % 100).padStart(2, '0')
}

export function money(s, order) {
  return new Intl.NumberFormat(s.lang === 'zh' ? 'zh-CN' : 'en-US', {
    style: 'currency', currency: order.currency
  }).format(order.amountMinor / 100)
}

export function date(s, iso, includeTime = false) {
  const options = includeTime
    ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }
    : { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }
  return new Intl.DateTimeFormat(s.lang === 'zh' ? 'zh-CN' : 'en-US', options).format(new Date(iso))
}

export const button = (id, label, cls = 'secondary', attrs = '') =>
  `<button type="button" data-act="${id}" data-testid="${id}" class="btn ${cls}" ${attrs}>${label}</button>`
export const submit = (id, label, cls = 'primary') =>
  `<button type="submit" class="btn ${cls}" data-testid="${id}">${label}</button>`
export const smallIcon = (id, name, label) =>
  button(id, icon(name), 'icon-only quiet', `aria-label="${label}" title="${label}"`)
export const against = (name, value) =>
  `<div class="pair"><span>${name}</span><strong>${value}</strong></div>`
export const field = (name, label, maximum, extra = '', value = '') =>
  `<label>${label}<input data-testid="${name}" name="${name}" required maxlength="${maximum}" value="${esc(value)}" ${extra}></label>`
export const memo = (name, label, maximum, rows, extra, value = '') =>
  `<label>${label}<textarea data-testid="${name}" name="${name}" maxlength="${maximum}" rows="${rows}" ${extra}>${esc(value)}</textarea></label>`
export const selected = active => `aria-pressed="${!!active}"`
export const form = (name, key = '') =>
  `<form autocomplete="off" data-form="${name}" data-scope="${name}/${esc(key)}">`
