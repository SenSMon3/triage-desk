import { test, expect } from '@playwright/test'

const demo = new URL('../../docs/inbox.html', import.meta.url).href

test('the offline demo filters, retries and closes a ticket without network access', async ({ page }) => {
  const requests: string[] = []
  page.on('request', request => { if (request.url().startsWith('http')) requests.push(request.url()) })
  await page.context().setOffline(true)
  await page.goto(demo)
  await expect(page.locator('mark')).toHaveText('two identical charges of $249')
  await page.getByRole('searchbox').fill('retry')
  await page.getByRole('button', { name: /Mobile app closes/ }).click()
  await page.getByRole('button', { name: 'Retry suggestion' }).click()
  await expect(page.locator('mark')).toHaveText('crash')
  await page.getByRole('button', { name: 'Confirm route' }).click()
  await expect(page.getByText('Review complete')).toBeVisible()
  await page.getByText('Suggestion failed').click()
  await expect(page.getByText('Revision 1')).toBeVisible()
  await page.getByRole('button', { name: 'Next open ticket' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Charged twice for one subscription')
  expect(requests).toEqual([])
})

test('a suggestion fills only untouched fields of a manual draft', async ({ page }) => {
  await page.goto(demo)
  await page.getByRole('button', { name: /CSV export/ }).click()
  await page.getByRole('combobox').selectOption('OTHER')
  await page.getByLabel(/Note/).fill('Waiting for details')
  await page.getByRole('button', { name: 'Suggest route' }).click()
  await expect(page.getByRole('combobox')).toHaveValue('OTHER')
  await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked()
  await expect(page.getByLabel(/Note/)).toHaveValue('Waiting for details')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Route changed')).toBeVisible()
})

for (const width of [320, 390, 1024, 1440]) {
  test('the page fits and supports intake at ' + width + ' px', async ({ page }) => {
    await page.setViewportSize({ width, height: 780 })
    await page.goto(demo)
    await page.getByRole('button', { name: /^New( ticket)?$/ }).first().click()
    await page.getByLabel('Subject').fill('订阅异常')
    await page.getByLabel('Message').fill('本月扣款两次。请核查。')
    await page.getByRole('button', { name: 'Create ticket' }).click()
    await expect(page.locator('h1')).toHaveText('订阅异常')
    await page.getByRole('combobox').selectOption('BILLING')
    await page.getByRole('radio', { name: 'High' }).check()
    await page.getByRole('button', { name: 'Confirm route' }).click()
    await expect(page.getByText('Routed manually')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    if (width < 820) await page.getByRole('button', { name: 'All tickets' }).click()
    await page.getByRole('button', { name: /Open \d+/ }).click()
    await page.getByRole('button', { name: /SSO sign-in loops/ }).click()
    await expect(page.locator('h1')).toContainText('SSO')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}
