// Invoked by deploy/test_browser.py. Java and Signal Yard both run on localhost.
const { chromium, expect } = require('@playwright/test')
const { join } = require('node:path')
const assert = require('node:assert/strict')

const origin = 'http://127.0.0.1:' + process.env.RETURNS_TEST_PORT
const secret = process.env.RETURNS_TEST_KEY
const capture = process.env.RETURNS_TEST_SCREENSHOTS
delete process.env.RETURNS_TEST_KEY

async function screenshot(page, name) {
  if (capture) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: join(capture, name + '.png'), animations: 'disabled', fullPage: true })
  }
}

async function concurrentReview(staff) {
  const { randomUUID, randomBytes } = require('node:crypto')
  const s = id => staff.getByTestId(id)
  const call = async (path, token, data) => {
    const res = await fetch(origin + '/api/returns/' + path, {
      method: data ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: data && JSON.stringify({ requestId: randomUUID(), ...data })
    })
    assert.equal(res.status, 200)
    return res.json()
  }
  const cases = []
  for (const orderId of ['RL-4271', 'RL-4272']) {
    const buyerToken = randomBytes(36).toString('base64url')
    const order = { orderId, item: orderId, amountMinor: 8400, currency: 'USD', returnable: true,
      deliveredOn: new Date().toISOString().slice(0, 10) }
    await call('orders', secret, { buyerToken, order })
    const row = await call('mine/cases', buyerToken, { reason: 'CHANGE_MIND', detail: 'Too small.', lang: 'en' })
    cases.push(row.id)
  }
  await s('filter-waitingOnStaff').click()
  await s('case-' + cases[0]).click()
  await expect(s('case-status')).toHaveAttribute('data-status', 'REVIEW', { timeout: 35_000 })
  await s('note').fill('Only for the first order')
  const current = await call('cases/' + cases[0], secret)
  await call('cases/' + cases[0] + '/actions', secret, {
    action: 'ASK', note: 'Is the item unused?', version: current.version
  })
  // A different operator moved this request out of the "Needs action" list.
  await expect(s('out-of-list')).toBeVisible({ timeout: 12_000 })
  await expect(s('case-status')).toHaveAttribute('data-status', 'NEEDS_INFO')
  await expect(s('approve')).toHaveCount(0)
  await s('case-' + cases[1]).click()
  await expect(s('note')).toHaveValue('', { timeout: 35_000 })
  await expect(s('out-of-list')).toHaveCount(0)
  console.log('A filtered queue refresh kept the previous customer selected.')
}

async function exercise(browser) {
  assert(secret && /^\d+$/.test(process.env.RETURNS_TEST_PORT))
  const staff = await browser.newPage({ viewport: { width: 1260, height: 840 } })
  const buyer = await browser.newPage({ viewport: { width: 390, height: 825 } })
  const s = id => staff.getByTestId(id)
  const b = id => buyer.getByTestId(id)
  const errors = []
  for (const page of [staff, buyer]) {
    page.setDefaultTimeout(12_000)
    page.on('pageerror', error => errors.push(error.name))
    page.on('response', r => { if (r.status() >= 400) errors.push(r.status()) })
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue()
      errors.push('external request')
      return route.abort()
    })
  }
  await staff.goto(origin + '/returns/?lang=zh&role=staff')
  await s('staff-token').fill(secret)
  await s('staff-login').click()
  await s('register-order').click()
  await s('orderId').fill('RL-4270')
  await s('item').fill('Canvas tote')
  await s('amount').fill('84.00')
  await s('currency').selectOption('USD')
  await s('deliveredOn').fill(new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10))
  await s('save-order').click()
  const access = await s('access-code').inputValue()
  assert(/^[\w-]{32,128}$/.test(access))
  await s('access-done').click()

  await buyer.goto(origin + '/returns/?lang=en')
  await b('buyer-token').fill(access)
  await b('buyer-login').click()
  await b('detail').fill('The straps are too short. The tags are still on.')
  await screenshot(buyer, 'apply')
  await b('apply').click()
  await expect(b('case-status')).toHaveAttribute('data-status', /SCREENING|REVIEW/)
  await s('cases-tab').click()
  await expect(s('assessment')).toContainText('14', { timeout: 35_000 })
  await expect(s('case-status')).toHaveAttribute('data-status', 'REVIEW')
  await expect(b('assessment')).toHaveCount(0)
  await screenshot(staff, 'staff-zh')
  await s('language').click()
  await expect(s('assessment')).toContainText('Recommend approval')
  await screenshot(staff, 'staff-en')
  await s('ask').click()
  await s('question').fill('Have you used the bag outside?')
  await s('send-question').click()
  await expect(s('case-status')).toHaveAttribute('data-status', 'NEEDS_INFO')
  await expect(b('timeline')).toContainText('used the bag', { timeout: 12_000 })
  await b('reply').fill('No, I only tried it on at home.')
  await b('send-reply').click()
  await expect(s('exchange')).toContainText('at home', { timeout: 12_000 })
  await s('note').fill('Return the bag with the tags to counter 7.')
  await s('approve').click()
  await expect(b('timeline')).toContainText('counter 7', { timeout: 12_000 })
  await b('carrier').fill('Parcel Post')
  await b('tracking').fill('PP-4270')
  await b('ship').click()
  await expect(b('case-status')).toHaveAttribute('data-status', 'SHIPPED')
  await screenshot(buyer, 'parcel')
  await expect(s('case-status')).toHaveAttribute('data-status', 'SHIPPED', { timeout: 12_000 })
  await s('receive').click()
  await expect(staff.getByRole('dialog')).toContainText('PP-4270')
  await s('confirm-receive').click()
  await s('reference').fill('PAY-4270')
  await s('paid-amount').fill('84.00')
  await s('paid-check').check()
  await s('record-refund').click()
  await expect(s('case-status')).toHaveAttribute('data-status', 'REFUNDED')
  await expect(b('case-status')).toHaveAttribute('data-status', 'REFUNDED', { timeout: 12_000 })
  await expect(b('timeline').locator('li')).toHaveCount(8)
  await expect(buyer.getByText('PAY-4270')).toBeVisible()
  await expect(b('assessment')).toHaveCount(0)
  await screenshot(buyer, 'receipt')
  await concurrentReview(staff)
  for (const page of [staff, buyer]) {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await page.getByTestId('logout').click()
    const visible = await page.evaluate(() => [location.href, document.body.innerHTML,
      JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join(' '))
    for (const term of [access, secret, 'PAY-4270']) assert(!visible.includes(term))
  }
  assert.deepEqual(errors, [])
  console.log('Verified two live sessions, worker, follow-up, shipping, receipt, 8 events and sign-out.')
}

;(async () => {
  const browser = await chromium.launch({ channel: process.env.DESK_BROWSER })
  try {
    await exercise(browser)
  } finally {
    await browser.close()
  }
})().catch(error => {
  console.error(error)
  process.exitCode = 1
})
