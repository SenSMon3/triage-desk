// Runs against an isolated installation via deploy/test_platform_browser.py.
const { chromium, expect } = require('@playwright/test')
const assert = require('node:assert/strict')

const origin = 'http://127.0.0.1:' + process.env.RETURNS_TEST_PORT
const staffKey = process.env.RETURNS_TEST_KEY
delete process.env.RETURNS_TEST_KEY

async function exercise(browser) {
  assert(staffKey && /^\d+$/.test(process.env.RETURNS_TEST_PORT))
  const staff = await browser.newPage({ viewport: { width: 1270, height: 850 } })
  const buyer = await browser.newPage({ viewport: { width: 375, height: 812 } })
  const s = id => staff.getByTestId(id)
  const b = id => buyer.getByTestId(id)
  const requests = []
  const errors = []
  const writes = []
  for (const page of [staff, buyer]) {
    page.setDefaultTimeout(15_000)
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', async route => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin !== origin) {
        errors.push('Unexpected external request')
        await route.abort()
        return
      }
      requests.push(req.url())
      if (req.method() === 'POST' && url.pathname.endsWith('/store')) {
        writes.push(req.postDataJSON().action)
      }
      await route.continue()
    })
  }
  const path = origin + '/returns/?view=shop'
  await staff.goto(path + '&lang=zh&role=staff')
  await s('staff-token').fill(staffKey)
  await s('staff-login').click()
  await s('import-order').click()
  const orderCode = await s('access-code').inputValue()
  assert(/^[a-zA-Z0-9_-]{32,128}$/.test(orderCode))
  await s('access-done').click()
  await buyer.goto(path + '&lang=en&role=buyer')
  await b('buyer-token').fill(orderCode)
  await b('buyer-login').click()
  await b('detail').fill('This was a duplicate order. The item is unused.')
  await b('apply').click()
  await expect(s('case-status')).toHaveAttribute('data-status', 'REVIEW', { timeout: 40_000 })
  await expect(s('assessment')).toBeVisible()
  await expect(b('assessment')).toHaveCount(0)
  await s('approve').click()
  await expect(b('tracking')).toHaveAttribute('readonly')
  const tracking = await b('tracking').inputValue()
  await b('ship').click()
  await expect(s('scan')).toBeVisible()
  await expect(s('receive')).toHaveCount(0)
  await s('scan').click()
  await expect(s('shipment').locator('li').nth(1)).toHaveAttribute('aria-current', 'step')
  await s('sync').click()
  await expect(staff.locator('body')).not.toHaveAttribute('aria-busy', 'true')
  await expect(s('receive')).toHaveCount(0)
  await expect(b('shipment').locator('li').nth(1)).toHaveAttribute('aria-current', 'step')
  await s('scan').click()
  await s('receive').click()
  await expect(staff.getByRole('dialog')).toContainText(tracking)
  await s('confirm-receive').click()
  await expect(s('record-refund')).toHaveCount(0)
  await s('scenario').selectOption('LOST')
  await s('refund').click()
  await s('confirm-refund').click()
  await expect(s('check-refund')).toBeVisible()
  await expect(s('refund')).toHaveCount(0)
  await expect(b('case-status')).toHaveAttribute('data-status', 'RECEIVED')
  await expect(buyer.locator('.receipt')).toHaveCount(0)

  // Reopen from the ordinary queue. A second operator can only query the
  // original payment, even after all in-memory browser state is discarded.
  await staff.goto(origin + '/returns/?lang=en&role=staff')
  await s('staff-token').fill(staffKey)
  await s('staff-login').click()
  await expect(s('refund')).toHaveCount(0)
  await s('check-refund').click()
  await expect(s('case-status')).toHaveAttribute('data-status', 'REFUNDED')
  const ref = await staff.locator('.receipt .pair strong').innerText()
  await expect(b('case-status')).toHaveAttribute('data-status', 'REFUNDED')
  await expect(buyer.locator('.receipt')).toContainText(ref)
  const reference = buyer.locator('.receipt .pair strong')
  assert(await reference.evaluate(el => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return range.getClientRects().length === 1
  }), 'The provider reference should fit in a single line on a 375px screen')
  assert.deepEqual(writes, ['SCAN', 'SYNC', 'SCAN', 'REFUND', 'CHECK_REFUND'])
  for (const page of [buyer, staff]) {
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await page.getByTestId('logout').click()
    const state = await page.evaluate(() =>
      [location.href, document.body.innerHTML, JSON.stringify(localStorage), JSON.stringify(sessionStorage)].join(' '))
    for (const value of [staffKey, orderCode, ref]) {
      assert(!requests.some(url => url.includes(value)))
      assert(!state.includes(value))
    }
  }
  assert.deepEqual(errors, [])
  console.log('Verified import, screening, two scans, inspection, one refund, lookup after sign-in and buyer receipt.')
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
