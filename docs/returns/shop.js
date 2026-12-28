import { icon, product, route } from './art.js'
import { esc, date, money, button, against, smallIcon, selected } from './markup.js'

const items = new Map([
  ['Canvas bag', [0, 'shopBag']], ['Ceramic cup', [1, 'shopCup']], ['Daypack', [3, 'shopPack']]
])
const scans = ['LABEL_CREATED', 'IN_TRANSIT', 'DELIVERED']
const scenarios = new Map([
  ['NORMAL', 'shopNormal'], ['LOST', 'shopLost'], ['DECLINE', 'shopDecline'], ['UNSENT', 'shopUnsent']
])

export function shopItem(s, order) {
  const item = items.get(order.item)
  return item ? s.t(item[1]) : esc(order.item)
}

export function shopProduct(order) {
  return product(items.get(order.item)?.[0])
}

export function activeOrder(s) {
  if (s.role === 'buyer') return s.buyer?.order
  return s.stock.find(o => o.orderId === (s.target || s.pick))
}

export function shopBar(s) {
  const { t, sandbox } = s
  const navigation = s.logged && (sandbox || s.role === 'staff')
  return `<div class="shop-bar">
    <span class="shop-badge">${icon('guard')}${t(sandbox ? 'shopDemo' : 'shopLocal')}</span>
    <span class="shop-info">${t(sandbox ? 'shopDemoText' : 'shopLocalText')}</span>
    <div class="shop-links">
      ${navigation ? button('shop-exit', icon('back') + t('shopExit'), 'small quiet') : ''}
      ${sandbox ? button('reset-demo', icon('reset') + t('reset'), 'small quiet') : ''}
    </div>
  </div>`
}

export function shopHeading(s) {
  const { t, role, target } = s
  return `<div class="title-line shop-heading">
    <h1 tabindex="-1">${t(target ? 'shopTitle' : 'shop')}</h1>
    ${smallIcon('refresh', 'refresh', t('refresh'))}
    ${target && (role === 'staff' || s.sandbox) ? button('shop-list', icon('shop') + t('shopList'), 'secondary small') : ''}
  </div>`
}

export function shopBrowser(s) {
  const { t, stock, pick } = s
  if (!stock.length) return `<section class="paper empty"><h2>${t('shopEmpty')}</h2></section>`
  const label = activeOrder(s).imported ? 'shopOpen' : s.sandbox ? 'shopImport' : 'shopImportLive'
  return `<section class="paper pad stack shop-catalog">
    <h2>${t('shopStart')}</h2>
    <p class="muted">${t(s.sandbox ? 'shopStartHint' : 'shopLiveHint')}</p>
    <div class="store-options" role="group" aria-label="${t('shopStart')}">${stock.map((order, i) =>
      `<button type="button" class="store-option" data-act="select-order" data-id="${esc(order.orderId)}"
        data-testid="shop-order-${i}" ${selected(order.orderId === pick)}>
        ${shopProduct(order)}
        <span class="grow"><strong>${shopItem(s, order)}</strong>
          ${order.imported ? '<small>' + t('shopImported') + '</small>' : ''}
          <bdi>${esc(order.orderId)}</bdi></span>
        <span class="total">${money(s, order)}</span><span class="choice">${icon('check')}</span>
      </button>`).join('')}
    </div>
    ${button('import-order', t(label) + icon('next'), 'primary fill')}
  </section>`
}

export function shopLabel(entry) {
  const { status, store } = entry
  if (status === 'SHIPPED') {
    return { LABEL_CREATED: 'shopPickup', IN_TRANSIT: 'shopTransit', DELIVERED: 'shopArrived' }[store.trackingState]
  }
  if (status === 'RECEIVED') {
    return { NONE: 'shopInspected', UNKNOWN: 'shopUnknown', PENDING: 'shopPending', DECLINED: 'shopDeclined' }[store.refundState]
  }
  return status === 'REFUNDED' ? 'shopSettled' : status
}

export function shopMessage(entry) {
  if (entry.status === 'APPROVED') return 'shopLabelText'
  if (entry.status === 'SHIPPED') return entry.store.trackingState === 'DELIVERED' ? 'shopWaitInspect' : 'shopTrackHint'
  if (entry.status === 'RECEIVED') return 'shopWaitRefund'
  if (entry.status === 'REFUNDED') return 'shopReceipt'
}

function progress(s, stage) {
  const labels = ['shopFrom', 'shopHub', 'shopTo']
  return `<ol class="shipment" aria-label="${s.t('shopProgress')}" data-testid="shipment">
    ${labels.map((label, i) => `<li class="${i < stage ? 'done' : ''}" ${i === stage ? 'aria-current="step"' : ''}>
      <span>${icon(i < stage ? 'check' : ['home', 'shipping', 'shop'][i])}</span>${s.t(label)}
    </li>`).join('')}
  </ol>`
}

export function shopCard(s, entry) {
  const { t } = s
  const order = activeOrder(s)
  if (!order) return ''
  const store = entry?.store || (s.role === 'buyer' ? s.buyer.store : order)
  const stage = Math.max(0, scans.indexOf(store.trackingState))
  const paid = entry?.status === 'REFUNDED'
  const tracking = entry?.tracking
  const scene = [order.orderId, entry?.status, stage, store.refundState].join('/')
  return `<section class="paper shop-card" data-scene="${esc(scene)}">
    ${route(stage, entry?.status, store.refundState)}
    <div class="pad">
      <div class="order-line">
        ${shopProduct(order)}
        <div class="grow"><strong>${shopItem(s, order)}</strong>
          <span class="sub">Vendure · <bdi>${esc(order.orderId)}</bdi></span></div>
        <strong class="total">${money(s, order)}</strong>
      </div>
      ${tracking ? progress(s, stage) : ''}
      <div class="shop-meta">
        ${against(t('shopPaid'), date(s, order.deliveredOn))}
        ${against(t('shopOutbound'), '<bdi>' + esc(store.outboundNumber) + '</bdi>')}
        ${tracking ? against(t('shopReturn'), esc(tracking.carrier) + ' · <bdi>' + esc(tracking.number) + '</bdi>') : ''}
        ${paid ? against(t('shopPayment'), '<span class="verified">' + icon('check') + t('shopSettled') + '</span>') : ''}
      </div>
    </div>
  </section>`
}

export function shopActions(s, entry) {
  const { t, storeEnabled } = s
  const { status, store, order } = entry
  if (!storeEnabled) return `<p class="notice">${icon('alert')}${t('shopDisabled')}</p>`
  if (status === 'SHIPPED') {
    const arrived = store.trackingState === 'DELIVERED'
    const hint = arrived ? 'shopInspectText' : 'shopScanHint'
    const scan = store.trackingState === 'LABEL_CREATED' ? 'shopScanPickup' : 'shopScanDelivery'
    return `<div class="stack">
      <p class="muted">${t(hint)}</p>
      ${!s.shop ? against(t('shopReturn'), esc(store.carrier) + ' · ' + esc(store.number)) : ''}
      ${arrived ? button('receive', icon('box') + t('shopInspect'), 'primary fill')
        : `<div class="actions">
          ${button('sync', icon('refresh') + t('shopSync'))}
          ${button('scan', icon('shipping') + t(scan), 'primary')}
        </div>`}
    </div>`
  }
  if (store.refundState === 'UNKNOWN' || store.refundState === 'PENDING') {
    const missing = store.refundState === 'UNKNOWN' && s.lookup?.id === entry.id && s.lookup.version === entry.version
    const hint = missing ? 'shopNoReceipt' : store.refundState === 'UNKNOWN' ? 'shopUnknownText' : 'shopPendingText'
    return `<div class="stack">
      <p class="notice">${icon('clock')}${t(hint)}</p>
      ${button('check-refund', icon('search') + t('shopCheck'), 'primary fill')}
      ${missing ? button('close-missing', t('shopCloseMissing'), 'secondary') : ''}
    </div>`
  }
  if (s.uncertain === entry.id) return button('verify-case', icon('refresh') + t('shopReload'), 'primary fill')
  const scenario = s.scenarioId === entry.id ? s.scenario
    : s.sandbox && store.refundState !== 'DECLINED' ? 'LOST' : 'NORMAL'
  return `<div class="stack">
    ${store.refundState === 'DECLINED' ? `<p class="notice">${icon('alert')}${t('shopDeclinedText')}</p>` : ''}
    <label>${t('shopScenario')}
      <select name="scenario" data-testid="scenario">${[...scenarios].map(([value, label]) =>
        `<option value="${value}" ${scenario === value ? 'selected' : ''}>${t(label)}</option>`).join('')}
      </select>
    </label>
    ${button('refund', icon('receipt') + t('shopRefund') + ' · ' + money(s, order), 'primary fill')}
  </div>`
}

export function refundPrompt(s, entry) {
  const label = scenarios.get(s.scenario)
  return `<div class="shop-meta">
    ${against(s.t('order'), esc(entry.order.orderId))}
    ${against(s.t('shopPayment'), money(s, entry.order) + ' ' + esc(entry.order.currency))}
    ${against(s.t('shopScenario'), s.t(label))}
  </div><p class="notice">${icon('guard')}${s.t('shopNoMoney')}</p>`
}
