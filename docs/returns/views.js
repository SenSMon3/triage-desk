import { icon, illustration, logo, product } from './art.js'
import { words } from './i18n.js'
import { esc, decimal, money, date, button, submit, smallIcon, against, field, memo, selected, form } from './markup.js'
import {
  activeOrder, shopItem, shopProduct, shopBar, shopBrowser, shopCard, shopHeading,
  shopActions, shopLabel, shopMessage, refundPrompt
} from './shop.js'

const reasons = { CHANGE_MIND: 'mind', DAMAGED: 'broken', WRONG_ITEM: 'change', OTHER: 'more' }
const stages = { SCREENING: 1, REVIEW: 1, NEEDS_INFO: 1, APPROVED: 2, SHIPPED: 2, RECEIVED: 3, REFUNDED: 4 }
const marks = { SCREENING: 'clock', REVIEW: 'staff', NEEDS_INFO: 'chat', APPROVED: 'box', SHIPPED: 'shipping',
  RECEIVED: 'shop', REFUNDED: 'check', CANCELLED: 'close', REJECTED: 'close' }
const eventLabels = { SCREENING: 'eventSCREENING', REVIEW: 'eventREVIEW', NEEDS_INFO: 'eventNEEDS_INFO', APPROVED: 'eventAPPROVED', SHIPPED: 'eventSHIPPED' }

function sampleIndex(s, order) {
  return s.samples.findIndex(x => x.order.orderId === order.orderId)
}

function itemName(s, order) {
  if (s.shop) return shopItem(s, order)
  const i = sampleIndex(s, order)
  return i < 0 ? esc(order.item) : s.t('sample' + i)
}

export function sampleMessage(s, reason) {
  if (s.shop) return words(s.lang)({
    CHANGE_MIND: 'shopMind', DAMAGED: 'shopDamage', WRONG_ITEM: 'sampleWrong', OTHER: 'sampleOther'
  }[reason])
  const i = sampleIndex(s, s.buyer.order)
  if (i < 0) return ''
  const key = { CHANGE_MIND: 'sampleMind' + i, DAMAGED: 'sampleDamage' + i, WRONG_ITEM: 'sampleWrong', OTHER: 'sampleOther' }[reason]
  return words(s.lang)(key)
}

function navigation(s) {
  const { t, lang, sandbox, role } = s
  const links = [
    ['demos', t('demos')], ['triage-desk', t('chat')], ['triage-desk/inbox.html', t('inbox')],
    ['signal-yard/shift', 'Signal Yard'], ['model-ferry', 'Model Ferry'],
    ['tool-receipts', 'Tool Receipts'], ['source-window', 'Source Window'],
    ['redis-inference-queue', 'Redis Inference Queue'], ['batch-lane', 'Batch Lane']
  ]
  const demos = `<a class="nav-link all-demos" href="https://sensmon3.github.io/demos/?lang=${lang}">${icon('back')}${t('demos')}</a>
    <details class="projects">
      <summary aria-label="${t('navigate')}">${icon('grid')}<span>${t('navigate')}</span>${icon('chevron')}</summary>
      <div class="links">${links.map(([path, label]) => `<a href="https://sensmon3.github.io/${path}${path.endsWith('.html') ? '' : '/'}?lang=${lang}">${label}${icon('next')}</a>`).join('')}</div>
    </details>`
  const help = `<a class="nav-link" target="_blank" rel="noreferrer" href="https://github.com/SenSMon3/triage-desk/blob/main/README${lang === 'zh' ? '.zh-CN' : ''}.md">${t('help')}${icon('external')}</a>`
  return `<header><div class="wrap mast">
    <div class="brand">${logo}Triage Desk <span>${t('returns')}</span></div>
    <div class="role seg" role="group" aria-label="${t('switchRole')}">
      ${button('buyer-tab', icon('buyer') + t('buyer'), '', selected(role === 'buyer') +
        (s.sandbox && s.shop && !s.target ? ' disabled' : ''))}
      ${button('staff-tab', icon('staff') + t('staff'), '', selected(role === 'staff'))}
    </div>
    <nav>${sandbox ? demos : help}
      ${button('language', t('language'), 'secondary small', `lang="${lang === 'en' ? 'zh-CN' : 'en'}"`)}
      ${!sandbox && s.logged ? smallIcon('logout', 'exit', t('logout')) : ''}
    </nav>
  </div></header>`
}

function demoBar(s) {
  const { t } = s
  return `<div class="demo-bar">
    <span class="demo-tag">${icon('guard')}${t('demo')}</span>
    <span class="demo-notice">${t('demoNotice')}</span>
    ${button('open-shop', icon('shipping') + t('shop'), 'secondary small')}
    ${button('reset-demo', icon('reset') + t('reset'), 'quiet small')}
  </div>`
}

function login(s, buyer) {
  const { t } = s
  const role = buyer ? 'buyer' : 'staff'
  return `${form('login', role)}
    <h1 ${s.modal ? 'id="dialog-title"' : ''}>${t(role + 'Login')}</h1>
    <p class="muted">${t(role + 'LoginText')}</p>
    ${field(role + '-token', t(buyer ? 'accessLabel' : 'staffKey'), buyer ? 128 : 240,
      'type="password" autocomplete="off" spellcheck="false" autocapitalize="none"')}
    ${submit(role + '-login', t(buyer ? 'open' : 'signIn') + icon('next'), 'primary fill')}
    <p class="hint">${icon('guard')}${t(buyer ? 'buyerSecure' : 'secure')}</p>
  </form>`
}

function orderLine(s, order) {
  return `<div class="order-line">${s.shop ? shopProduct(order) : product(sampleIndex(s, order))}
    <div class="grow"><strong>${itemName(s, order)}</strong><span class="sub">${s.t('order')} <bdi>${esc(order.orderId)}</bdi></span></div>
    <strong class="total">${money(s, order)}</strong>
  </div>`
}

function sampleMenu(s, order) {
  const { t } = s
  return `<div class="samples" role="group" aria-label="${t('selectOrder')}">
    ${s.samples.map(({ order: sample }, i) => button('sample-' + i,
      product(i) + `<span><span class="long">${itemName(s, sample)}</span><span class="short">${t('short' + i)}</span>
        <small>${t(['normal', 'late', 'custom'][i])}</small></span>`,
      'sample', selected(sample.orderId === order.orderId))).join('')}
    ${button('open-code', icon('key') + `<span class="long">${t('openCode')}</span><span class="short">${t('shortCode')}</span>`, 'quiet small')}
  </div>`
}

function stagesBar(s, entry) {
  const step = entry ? stages[entry.status] : 0
  if (step === undefined) return ''
  return `<ol class="stages" aria-label="${s.t('stageLabel')}">${[0, 1, 2, 3].map(i =>
    `<li class="${i < step ? 'past' : ''}" ${i === step ? 'aria-current="step"' : ''}>
      <span>${i < step ? icon('check') : i + 1}</span>${s.t('step' + i)}
    </li>`).join('')}</ol>`
}

function isReply(entry, index) {
  return entry.events[index].status === 'REVIEW' && entry.events[index - 1]?.status === 'NEEDS_INFO'
}

function eventName(entry, index) {
  const { status } = entry.events[index]
  if (isReply(entry, index)) return 'eventReply'
  if (entry.store) {
    const repeated = entry.events[index - 1]?.status === status
    if (status === 'SHIPPED' && repeated) return 'shopTrackingUpdate'
    if (status === 'RECEIVED') return repeated ? 'shopPaymentUpdate' : 'shopInspected'
    if (status === 'REFUNDED') return 'shopSettled'
  }
  return eventLabels[status] || status
}

function activity(s, entry) {
  const items = [...entry.events].reverse()
  return `<section class="activity" data-testid="timeline"><h3>${icon('history')}${s.t('history')}</h3>
    <ol>${items.map((event, i) => `<li>
      <span>${s.t(eventName(entry, items.length - 1 - i))}</span>
      <time datetime="${esc(event.at)}">${date(s, event.at, true)}</time>
      ${event.note ? `<p class="multiline">${esc(event.note)}</p>` : ''}
    </li>`).join('')}</ol>
    <div class="tiny">${s.t('case')} <bdi>${esc(entry.id)}</bdi></div>
  </section>`
}

function status(s, entry, heading = 'h2') {
  const label = entry.store ? shopLabel(entry) : entry.status
  return `<${heading} tabindex="-1" class="status ${entry.status.toLowerCase()}" data-testid="case-status" data-status="${entry.status}">
    <span class="sign">${icon(marks[entry.status])}</span>${s.t(s.role === 'buyer' && entry.status === 'NEEDS_INFO' ? 'replyHeading' : label)}
  </${heading}>`
}

function tracking(s, entry) {
  return `<div class="tracking">
    ${against(s.t('carrier'), esc(entry.tracking.carrier))}
    ${against(s.t('tracking'), esc(entry.tracking.number))}
  </div>`
}

function receipt(s, entry) {
  const { t } = s
  return `<div class="receipt">
    <div class="heading"><h3>${icon('receipt')}${t('report')}</h3><strong>${money(s, entry.refund)}</strong></div>
    ${against(t('reference'), esc(entry.refund.reference))}
  </div>`
}

function request(s, order) {
  const { t } = s
  const reason = s.buyerReason
  return `${form('apply', order.orderId)}
    <h2>${t('request')}</h2>
    ${!order.returnable ? `<p class="notice">${t('specialNote')}</p>` : ''}
    <fieldset class="reasons"><legend>${t('reason')}</legend>
      <div class="two">${Object.entries(reasons).map(([value, name]) =>
        `<label><input type="radio" name="reason" value="${value}" data-testid="reason-${value}" ${reason === value ? 'checked' : ''}>
          <span>${icon(name)}${t(value)}</span></label>`).join('')}
      </div>
    </fieldset>
    <div>${memo('detail', t('detail'), 1200, 4, `required placeholder="${t('placeholder')}"`, sampleMessage(s, reason))}
      <div class="hint">${icon('guard')}${t('protect')}</div>
    </div>
    ${submit('apply', t('apply') + icon('next'), 'primary fill')}
  </form>`
}

function ship(s, entry) {
  const { t } = s
  const { store } = entry
  if (store) return `${form('ship', entry.id)}
    <div class="label-stub">
      ${field('carrier', t('carrier'), 80, 'readonly', store.carrier)}
      ${field('tracking', t('shopReturn'), 120, 'readonly', store.number)}
    </div>
    ${submit('ship', t('shopShip') + icon('shipping'), 'primary fill')}
  </form>`
  return `${form('ship', entry.id)}
    ${field('carrier', t('carrier'), 80, '', s.sandbox ? (s.lang === 'zh' ? '示例快递' : 'Parcel Post') : '')}
    ${field('tracking', t('tracking'), 120, 'spellcheck="false"', s.sandbox ? 'RP-' + entry.order.orderId : '')}
    ${submit('ship', t('ship') + icon('shipping'), 'primary fill')}
  </form>`
}

function replyForm(s, entry) {
  const { t } = s
  return `${form('reply', entry.id + '/' + entry.version)}
    <div>${memo('reply', t('reply'), 1000, 3, 'required')}
      <div class="hint">${icon('guard')}${t('protect')}</div>
    </div>
    ${submit('send-reply', t('sendReply') + icon('next'), 'primary fill')}
  </form>`
}

function buyerProgress(s, entry) {
  const { t } = s
  const st = entry.status
  const text = (entry.store && shopMessage(entry)) || { SCREENING: s.sandbox ? 'practiceCheck' : 'screenText', REVIEW: 'reviewText',
    APPROVED: 'approvalText', SHIPPED: 'shippedText', RECEIVED: 'receivedText',
    REFUNDED: s.sandbox ? 'practiceReceipt' : 'refundedText', REJECTED: 'rejectedText',
    CANCELLED: 'cancelledText' }[st]
  const handoff = { REVIEW: 'toStaff', SHIPPED: entry.store ? 'shopToStaff' : 'toStaffReceive',
    RECEIVED: entry.store ? 'shopToRefund' : 'toStaffRefund' }[st]
  const last = eventName(entry, entry.events.length - 1)
  const system = ['eventReply', 'shopTrackingUpdate', 'shopPaymentUpdate', 'shopSettled'].includes(last)
  const note = system ? '' : entry.events.at(-1)?.note
  return `<div class="stack">
    ${status(s, entry)}
    ${text ? `<p class="muted">${t(text)}</p>` : ''}
    ${st === 'SCREENING' ? `<div class="checking"><span></span></div>` : ''}
    ${note ? `<div class="note"><h3>${t(st === 'APPROVED' ? 'instructions' : 'noteFromShop')}</h3><p class="multiline">${esc(note)}</p></div>` : ''}
    ${st === 'NEEDS_INFO' ? replyForm(s, entry) : ''}
    ${st === 'APPROVED' ? ship(s, entry) : ''}
    ${entry.refund ? receipt(s, entry) : ''}
    ${entry.tracking && !s.shop ? tracking(s, entry) : ''}
    ${s.sandbox && handoff ? button('to-staff', icon('staff') + t(handoff) + icon('next'), 'primary fill') : ''}
    ${st === 'CANCELLED' ? button('reapply', icon('reset') + t('reapply'), 'primary fill') : ''}
    <details class="summary">
      <summary>${t('requestDetails')}${icon('chevron')}</summary>
      <strong>${t(entry.reason)}</strong><p class="multiline">${esc(entry.detail)}</p>
    </details>
    ${['SCREENING', 'REVIEW', 'NEEDS_INFO', 'APPROVED'].includes(st) ? button('cancel', t('cancel'), 'quiet negative small') : ''}
  </div>`
}

function buyerDesk(s) {
  const { t, buyer } = s
  const { order } = buyer
  const entry = s.again ? null : buyer.case
  return `<div class="title-line">
      <h1 tabindex="-1">${t('buyerTitle')}</h1>${smallIcon('refresh', 'refresh', t('refresh'))}
    </div>
    ${s.sandbox ? sampleMenu(s, order) : ''}
    <div class="buyer-grid">
      <section class="paper buyer-order">
        ${illustration(entry?.status)}
        <div class="pad">
          ${orderLine(s, order)}
          ${against(t('delivered'), date(s, order.deliveredOn))}
          ${stagesBar(s, entry)}
        </div>
      </section>
      <section class="paper pad buyer-action">${entry ? buyerProgress(s, entry) : request(s, order)}</section>
      ${entry ? `<div class="paper pad buyer-history">${activity(s, entry)}</div>` : ''}
    </div>`
}

function agentCheck(s, entry) {
  const { t } = s
  const a = entry.assessment
  if (!a) return `<p class="notice">${icon('alert')}${t('noAssessment')}</p>`
  const manual = a.decision !== 'RECOMMEND_APPROVAL'
  const len = s.lang === 'zh' ? '天' : a.windowDays === 1 ? ' day' : ' days'
  return `<section class="assessment ${manual ? 'exception' : ''}" data-testid="assessment">
    <div class="heading"><h3>${icon('agent')}Signal Yard</h3><span class="tag">${t(manual ? 'manual' : 'advice')}</span></div>
    ${hasQuestions(entry) ? `<p class="scope">${t('initialOnly')}</p>` : ''}
    <p class="multiline">${esc(a.summary)}</p>
    <details>
      <summary>${icon('receipt')}${t('quote')} · ${a.windowDays}${len}${icon('chevron')}</summary>
      <blockquote>${esc(a.policy.quote)}</blockquote>
      <code>${esc(a.policy.path)}#L${a.policy.line}</code>
    </details>
    ${a.draft ? `<details>
      <summary>${icon('chat')}${t('draft')}${icon('chevron')}</summary>
      <p class="multiline">${esc(a.draft)}</p>
    </details>` : ''}
  </section>`
}

function buyerMessage(s, entry) {
  const { t } = s
  const age = entry.ageDays === 0 ? t('sameDay') : s.lang === 'zh'
    ? `签收 ${entry.ageDays} 天后提交`
    : `${entry.ageDays} ${t(entry.ageDays === 1 ? 'day' : 'days')} ${t('after')}`
  return `<section class="message">
    <div class="heading"><h3>${icon('buyer')}${t(entry.reason)}</h3><span class="sub">${age}</span></div>
    <p class="multiline">${esc(entry.detail)}</p>
  </section>`
}

function hasQuestions(entry) {
  return entry.events.some(event => event.status === 'NEEDS_INFO')
}

function exchanges(s, entry) {
  if (!hasQuestions(entry)) return ''
  const messages = entry.events.flatMap((event, i) => {
    const buyer = isReply(entry, i)
    if (!buyer && event.status !== 'NEEDS_INFO') return []
    return [`<li class="${buyer ? 'from-buyer' : 'from-shop'}">
      <strong>${s.t(buyer ? 'buyer' : 'staff')}</strong>
      <p class="multiline">${esc(event.note)}</p></li>`]
  })
  const latestCount = messages.length % 2 === 0 ? 2 : 1
  return `<section class="exchange" data-testid="exchange">
    <h3>${icon('chat')}${s.t('exchange')}</h3>
    ${messages.length > latestCount ? `<details><summary>${s.t('earlier')}${icon('chevron')}</summary>
      <ol>${messages.slice(0, -latestCount).join('')}</ol></details>` : ''}
    <ol>${messages.slice(-latestCount).join('')}</ol>
  </section>`
}

function staffActions(s, entry) {
  const { t } = s
  const st = entry.status
  const toBuyer = label => s.sandbox ? button('to-buyer', icon('buyer') + t(label) + icon('next'), 'primary fill') : ''
  const instructions = entry.store
    ? (entry.assessment?.decision === 'RECOMMEND_APPROVAL' ? t('shopApprove') : '')
    : (s.sandbox ? t('demoAddress') : '')
  const hint = entry.store && !instructions ? t('shopReviewHint') : t('approvalPlaceholder')
  if (st === 'SCREENING') return `<div class="stack">
    <p class="muted">${t('screeningStaff')}</p><div class="checking"><span></span></div>
    ${button('take-over', t('takeOver'))}
  </div>`
  if (st === 'NEEDS_INFO') return `<p class="muted">${t('staffWaiting')}</p>${toBuyer('replyAsBuyer')}`
  if (st === 'REVIEW') return `${form('approve', entry.id + '/' + entry.version)}
    ${entry.events.filter(event => event.status === 'NEEDS_INFO').length < 5
      ? button('ask', icon('chat') + t('ask'), 'small secondary ask')
      : `<p class="muted">${t('limitReached')}</p>`}
    ${memo('note', t('approvalNote'), 1000, 3, `required placeholder="${hint}"`, instructions)}
    <div class="actions">
      ${button('reject', t('reject'), 'secondary negative')}
      ${submit('approve', icon('check') + t('approve'))}
    </div>
  </form>`
  if (entry.store && ['SHIPPED', 'RECEIVED'].includes(st)) return shopActions(s, entry)
  if (st === 'SHIPPED') return `${tracking(s, entry)}${button('receive', icon('shop') + t('receive'), 'primary fill')}`
  if (st === 'RECEIVED') return `${form('record', entry.id)}
    <p class="notice">${icon('receipt')}${t('recordHint')}</p>
    <div class="two">
      ${field('reference', t('reference'), 120, `spellcheck="false" placeholder="${t('referencePlaceholder')}"`, s.sandbox ? 'RF-' + entry.order.orderId : '')}
      ${field('paid-amount', t('amountPaid') + ' · ' + entry.order.currency, 14, 'inputmode="decimal"', s.sandbox ? decimal(entry.order.amountMinor) : '')}
    </div>
    ${memo('refund-note', t('optionalNote'), 1000, 2, '')}
    <label class="check"><input type="checkbox" required name="paid-check" data-testid="paid-check">${t('refundedConfirm')}</label>
    ${submit('record-refund', icon('check') + t('record'), 'primary fill')}
  </form>`
  if (st === 'REFUNDED') return receipt(s, entry) + toBuyer('toBuyerReceipt')
  const text = { APPROVED: 'staffApproved', REJECTED: 'staffRejected', CANCELLED: 'staffCancelled' }[st]
  return `<p class="muted">${t(text)}</p>${toBuyer(st === 'APPROVED' ? 'toBuyerShip' : 'toBuyer')}`
}

function caseView(s, entry) {
  return `<div class="case-header">
      ${status(s, entry)}${orderLine(s, entry.order)}
      <div class="heading"><span class="sub">${s.t('delivered')} · ${date(s, entry.order.deliveredOn)}</span>
        ${button('order-details', s.t('orderDetails') + icon('next'), 'quiet small')}
      </div>
      ${!entry.order.returnable ? `<p class="notice">${s.t('specialNote')}</p>` : ''}
    </div>
    ${buyerMessage(s, entry)}
    ${exchanges(s, entry)}
    ${entry.status === 'REVIEW' ? agentCheck(s, entry) : ''}
    ${staffActions(s, entry)}
    ${entry.tracking && entry.status !== 'SHIPPED' ? tracking(s, entry) : ''}
    ${entry.assessment && entry.status !== 'REVIEW'
      ? `<details class="summary"><summary>${s.t('assessment')}${icon('chevron')}</summary>${agentCheck(s, entry)}</details>` : ''}
    ${activity(s, entry)}`
}

function orderView(s, order) {
  const { t } = s
  return `<h2 tabindex="-1">${t('order')}</h2>
    ${orderLine(s, order)}
    ${against(t('delivered'), date(s, order.deliveredOn))}
    ${against(t('returnable'), order.returnable ? icon('check') + t('yes') : t('special'))}
    ${button('order-returns', t('orderReturns') + icon('next'))}
    ${s.sandbox ? button('to-buyer', icon('buyer') + t('buyerAccess'), 'primary fill') : ''}
    <div class="stack">
      <h3>${icon('key')}${t('accessLabel')}</h3>
      <p class="muted">${t('rotateText')}</p>
      ${button('rotate-code', t('rotate'))}
    </div>`
}

function queueRow(s, row) {
  const { staff, t } = s
  const isCase = staff.kind === 'cases'
  const order = isCase ? row.order : row
  const id = isCase ? row.id : row.orderId
  const action = isCase ? 'case' : 'order'
  const active = (isCase ? staff.focus?.id : staff.focus?.orderId) === id
  const description = isCase
    ? `<span class="tag ${row.status.toLowerCase()}">${t(row.status)}</span><small>${t(row.reason)}</small>`
    : `<span>${date(s, row.deliveredOn)}</span><small>${money(s, order)}</small>`
  return `<button type="button" class="queue-row" data-act="${action}" data-id="${esc(id)}"
      data-testid="${action}-${esc(id)}" aria-current="${active}">
    <span><strong>${itemName(s, order)}</strong><small><bdi>${esc(order.orderId)}</bdi></small></span>
    <span>${description}</span>
  </button>`
}

function queue(s) {
  const { t, staff } = s
  const isCase = staff.kind === 'cases'
  const label = t(isCase ? 'search' : 'searchOrder')
  const rows = staff.rows
  return `<aside class="paper queue" aria-label="${t('queue')}">
    <div class="queue-head">
      <div class="seg" role="group" aria-label="${t('queue')}">
        ${button('cases-tab', t('cases'), '', selected(isCase))}
        ${button('orders-tab', t('orders'), '', selected(!isCase))}
      </div>
      <form data-form="search" class="search" role="search">
        <input name="q" autocapitalize="none" data-testid="search" type="search" aria-label="${label}" placeholder="${label}" maxlength="64" value="${esc(staff.q)}" spellcheck="false" autocomplete="off">
        <button type="submit" aria-label="${label}">${icon('search')}</button>
      </form>
      ${isCase ? `<div class="filters" role="group" aria-label="${t('filter')}">
        ${['all','waitingOnStaff','closed'].map(key =>
          button('filter-' + key, t(key), 'small quiet', selected(staff.filter === key))).join('')}
      </div>` : ''}
    </div>
    <div class="rows">${rows.map(row => queueRow(s, row)).join('') || `<p class="muted">${t('noMatch')}</p>`}</div>
    ${staff.offset || staff.rows.length >= 200 ? `<div class="page-turn">
      ${button('previous-page', icon('back') + t('previous'), 'small quiet', staff.offset ? '' : 'disabled')}
      <span>${staff.offset / 200 + 1}</span>
      ${button('next-page', t('next') + icon('next'), 'small quiet', staff.rows.length >= 200 ? '' : 'disabled')}
    </div>` : ''}
  </aside>`
}

function emptyDesk(s) {
  const { t, staff } = s
  const isCase = staff.kind === 'cases'
  const filtered = staff.q || staff.offset || (isCase && staff.filter !== 'all')
  const k = filtered ? 'noMatch' : isCase ? 'noReturns' : 'noOrders'
  return `<div class="empty">
    ${icon(filtered ? 'search' : isCase ? 'box' : 'shop')}
    <h2>${t(k)}</h2>
    <p class="muted">${t(k === 'noReturns' && s.sandbox ? 'noReturnsSample' : k + 'Text')}</p>
    ${filtered ? button('clear-query', t('clear')) : isCase && s.sandbox
      ? button('to-buyer', t('buyerAccess') + icon('next'), 'primary') : ''}
  </div>`
}

function staffDesk(s) {
  const { staff, t } = s
  const key = staff.kind === 'cases' ? 'id' : 'orderId'
  const outside = staff.focus && !staff.rows.some(row => row[key] === staff.focus[key])
  return `<div class="title-line">
    <h1>${t('staffTitle')}</h1>${smallIcon('refresh', 'refresh', t('refresh'))}
    ${!s.sandbox && s.storeEnabled ? button('open-shop', icon('shop') + t('shop'), 'small secondary') : ''}
    ${button('register-order', icon('plus') + t('newOrder'), 'primary small')}
  </div>
  <div class="staff-grid">
    ${queue(s)}
    <section class="paper pad stack staff-detail">
      ${outside ? '<p class="notice" data-testid="out-of-list">' + t('outOfList') + '</p>' : ''}
      ${staff.focus ? (staff.kind === 'cases' ? caseView(s, staff.focus) : orderView(s, staff.focus)) : emptyDesk(s)}
    </section>
  </div>`
}

function storeStaff(s, entry) {
  const { t } = s
  if (!entry) return `<h2>${t('shopWaiting')}</h2>
    ${s.sandbox ? button('to-buyer', t('buyerAccess') + icon('next'), 'primary fill') :
      `<p class="muted">${t('shopWaitingText')}</p>
       <a class="btn primary" href="?lang=${s.lang}&amp;view=shop&amp;role=buyer" target="_blank" rel="noreferrer">${t('shopBuyer')}${icon('external')}</a>
       ${button('rotate-code', t('rotate'))}`}`
  const review = ['REVIEW', 'SCREENING', 'NEEDS_INFO'].includes(entry.status)
  return `${status(s, entry)}
    ${review ? buyerMessage(s, entry) + exchanges(s, entry) : ''}
    ${entry.status === 'REVIEW' ? agentCheck(s, entry) : ''}
    ${staffActions(s, entry)}
    ${!review ? `<details class="summary">
      <summary>${t('buyerRequest')}${icon('chevron')}</summary>
      ${buyerMessage(s, entry)}${exchanges(s, entry)}
      ${entry.assessment ? agentCheck(s, entry) : ''}
    </details>` : ''}`
}

function shopDesk(s) {
  const buyer = s.role === 'buyer'
  const entry = buyer ? s.buyer.case : s.staff.focus
  const browsing = !buyer && !s.target
  const card = shopCard(s, entry)
  const content = buyer ? (!entry || s.again ? request(s, s.buyer.order) : buyerProgress(s, entry)) : storeStaff(s, entry)
  return `${shopHeading(s)}
    <div class="shop-grid">
      ${card}
      ${browsing ? shopBrowser(s) :
        `<section class="paper pad stack shop-action ${buyer ? 'buyer-action' : 'staff-detail'}">${content}</section>`}
      ${entry ? `<div class="paper pad shop-history">${activity(s, entry)}</div>` : ''}
    </div>`
}

function notice(s) {
  return `<div class="feedback" role="alert" ${s.error ? '' : 'hidden'}>
    ${icon('alert')}<span>${s.error ? s.t(s.error) : ''}</span>
    ${smallIcon('clear-error', 'close', s.t('close'))}
  </div>`
}

function workspaceBody(s) {
  const { t, service, role } = s
  if (service === 'starting') return `<p class="loading" role="status">${t('waiting')}</p>`
  if (service !== 'ready') return `<section class="paper offline pad stack">
    <h1>${t('outage')}</h1><p>${t(service === 'disabled' ? 'disabled' : 'outageBody')}</p>
    ${button('retry', t('retry'))}</section>`
  if (!s.logged) return `<div class="login-grid">
    <div class="welcome">${illustration()}${stagesBar(s)}</div>
    <section class="paper pad">${login(s, role === 'buyer')}</section>
  </div>`
  return s.shop ? shopDesk(s) : role === 'buyer' ? buyerDesk(s) : staffDesk(s)
}

export function workspace(state) {
  const s = { ...state, t: words(state.lang) }
  return `${navigation(s)}
    <main class="wrap">
      ${s.shop && (s.storeEnabled || s.sandbox) ? shopBar(s) : s.sandbox ? demoBar(s) : ''}
      ${notice(s)}
      ${workspaceBody(s)}
    </main>
    <footer class="wrap">
      <span>${s.sandbox ? icon('guard') + s.t('privacy') : 'Triage Desk'}</span>
      <a href="https://github.com/SenSMon3/triage-desk" rel="noreferrer" target="_blank">GitHub ${icon('external')}</a>
    </footer>`
}

function registration(s) {
  const { t } = s
  const today = new Date().toISOString().slice(0, 10)
  return `${field('orderId', t('orderId'), 64, `pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,63}" title="${t('orderHint')}" spellcheck="false"`)}
    ${field('item', t('item'), 160)}
    <div class="two">
      ${field('amount', t('paid'), 14, 'inputmode="decimal" placeholder="0.00"')}
      <label>${t('currency')}<select name="currency" data-testid="currency">
        ${(s.lang === 'zh' ? ['CNY','USD','EUR'] : ['USD','EUR','CNY']).map(value => `<option>${value}</option>`).join('')}
      </select></label>
    </div>
    ${field('deliveredOn', t('delivered') + ' · UTC', 10, `type="date" max="${today}"`)}
    <div>
      <label class="check"><input name="returnable" data-testid="returnable" type="checkbox" checked>${t('returnable')}</label>
      <p class="hint">${t('returnableHint')}</p>
    </div>`
}

export function sheet(state) {
  const s = { ...state, t: words(state.lang) }
  const { t, modal, staff } = s
  if (!modal) return ''
  if (modal === 'access') return `<section class="stack pad">
    <h2 id="dialog-title">${t('accessTitle')}</h2>
    ${orderLine(s, s.accessOrder)}
    <p class="muted">${t('accessText')}</p>
    <textarea data-testid="access-code" aria-label="${t('accessLabel')}" rows="2" readonly spellcheck="false" wrap="soft"></textarea>
    ${button('copy', icon('copy') + t('copy'))}
    <span role="status" class="copy-result" hidden></span>
    <div class="actions">
      ${s.sandbox ? button('try-order', t('buyerAccess')) : ''}
      ${button('access-done', t('done'), 'primary')}
    </div>
  </section>`
  if (modal === 'buyerLogin') return `<section class="pad">
    ${smallIcon('dismiss', 'close', t('close'))}${notice(s)}${login(s, true)}
  </section>`
  const [title, id, action, warning] = {
    reset: ['resetTitle', 'confirm-reset', 'resetConfirm', true],
    cancel: ['cancelTitle', 'confirm-cancel', 'confirmCancel', true],
    reject: ['rejectTitle', 'confirm-reject', 'confirmReject', true],
    ask: ['ask', 'send-question', 'sendQuestion', false],
    receive: staff.focus?.store ? ['shopInspectTitle', 'confirm-receive', 'shopPass', false]
      : ['receiveTitle', 'confirm-receive', 'receive', false],
    refund: ['shopRefundTitle', 'confirm-refund', 'shopConfirm', false],
    'close-missing': ['shopCloseTitle', 'confirm-close-missing', 'shopCloseConfirm', true],
    rotate: ['rotateTitle', 'confirm-rotate', 'rotate', true],
    register: ['registerTitle', 'save-order', 'register', false]
  }[modal]
  function content() {
    if (modal === 'register') return registration(s)
    if (modal === 'reject') return memo('reject-note', t('rejectReason'), 1000, 4, 'required')
    if (modal === 'ask') {
      const a = staff.focus.assessment
      const suggestion = !hasQuestions(staff.focus) && a?.decision === 'MANUAL_REVIEW'
        && /^(Could you |Please confirm |麻烦描述|麻烦告诉|请确认)/i.test(a.draft)
      return `${memo('question', t('question'), 1000, 4, `required placeholder="${t('questionHint')}"`)}
        ${suggestion ? button('use-draft', t('useDraft'), 'secondary small') : ''}
        <span class="hint">${icon('guard')}${t('publicNote')}</span>`
    }
    if (modal === 'refund') return refundPrompt(s, staff.focus)
    if (modal === 'close-missing') return orderLine(s, staff.focus.order) + `<p>${t('shopCloseHint')}</p>`
    if (modal === 'receive') return `<p class="muted">${t(staff.focus.store ? 'shopInspectText' : 'receiveText')}</p>
      ${staff.focus.store ? orderLine(s, staff.focus.order) : ''}
      ${tracking(s, staff.focus)}${memo('receive-note', t('optionalNote'), 1000, 2, '')}`
    if (modal === 'rotate') return orderLine(s, s.shop ? activeOrder(s) : staff.focus) + `<p class="muted">${t('rotateText')}</p>`
    return `<p class="muted">${t(modal + 'Text')}</p>`
  }
  return `<section class="stack pad">
    <div class="heading"><h2 id="dialog-title">${t(title)}</h2>${smallIcon('dismiss', 'close', t('close'))}</div>
    ${notice(s)}
    ${form(modal, staff.focus ? staff.focus.id + '/' + staff.focus.version : '')}
      ${content()}
      <div class="actions">${button('dismiss', t('back'))}${submit(id, t(action), warning ? 'danger' : 'primary')}</div>
    </form>
  </section>`
}
