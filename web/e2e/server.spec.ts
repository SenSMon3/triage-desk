import { test, expect } from '@playwright/test'

test('live Java service persists a human override and blocks a stale browser tab', async ({ page, context }) => {
  const origin = 'http://127.0.0.1:18313'
  await page.goto(origin)
  await expect(page.getByText('Local rules')).toBeVisible()
  await page.locator('header').getByRole('button', { name: 'New ticket' }).click()
  await page.getByLabel('Subject').fill('支付问题 · January')
  await page.getByLabel('Message').fill('账单中出现重复扣款。I was charged twice. <b>无 HTML</b>')
  await page.getByRole('button', { name: 'Create ticket' }).click()
  await page.getByRole('button', { name: 'Suggest route' }).click()
  await expect(page.locator('mark')).toHaveText('charged')
  await expect(page.locator('.body')).toContainText('<b>无 HTML</b>')
  await expect(page.locator('.body b')).toHaveCount(0)
  const other = await context.newPage()
  await other.goto(origin)
  await expect(other.locator('mark')).toHaveText('charged')
  await page.getByRole('radio', { name: 'Urgent' }).check()
  await page.getByLabel('Reviewer', { exact: true }).fill('周晴')
  await page.getByLabel(/Note/).fill('已核对两笔扣款')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Review complete')).toBeVisible()
  await other.getByLabel('Reviewer', { exact: true }).fill('Another reviewer')
  await other.getByRole('button', { name: 'Confirm route' }).click()
  await expect(other.getByRole('alert')).toContainText('changed')
  await other.getByRole('button', { name: 'Reload' }).click()
  await expect(other.getByText('Review complete')).toBeVisible()
  await expect(other.locator('.completed')).toContainText('周晴')
  await expect(other.locator('.completed')).toContainText('已核对两笔扣款')
  const snapshot = await (await page.request.get(origin + '/api/tickets/1')).json()
  expect(snapshot.events.map((event: { action: string }) => event.action))
    .toEqual(['CREATED', 'SUGGESTED', 'OVERRIDDEN'])
  expect(snapshot.review.priority).toEqual('URGENT')
})

test('a lost handoff response can be retried without creating another ticket', async ({ page }) => {
  const origin = 'http://127.0.0.1:18313'
  const before: unknown[] = await (await page.request.get(origin + '/api/tickets')).json()
  const payloads: string[] = []
  await page.route('**/api/handoffs', async route => {
    payloads.push(route.request().postData()!)
    if (payloads.length === 1) {
      const result = await route.fetch()
      expect(result.ok()).toBeTruthy()
      await route.abort()
    } else await route.continue()
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(origin + '/?lang=zh')
  await page.locator('#open-chat').click()
  await expect(page).toHaveURL(origin + '/chat?lang=zh&case=double')
  await page.locator('#approve').click()
  await expect(page.locator('body')).toHaveAttribute('data-phase', 'done')
  await page.locator('#question').fill('我已经等了5个工作日了，还没到账。不要转发这句话')
  await page.locator('#question').press('Enter')
  await expect(page.locator('.handoffLink')).toBeVisible()
  await page.locator('.handoffLink').click()
  expect(payloads).toEqual([])
  await page.locator('button.transfer').click()
  await expect(page.locator('.saveError')).toBeVisible()
  await page.locator('button.transfer').click()
  await expect(page.locator('.ticketSaved')).toBeVisible()
  expect(payloads).toHaveLength(2)
  expect(payloads[0]).toEqual(payloads[1])
  expect(payloads[0]).not.toContain('不要转发')
  await page.locator('a.transfer').click()
  await expect(page.locator('h1')).toHaveText('退款超过预计时间')
  await expect(page.locator('.body')).toContainText('5 个工作日')
  await expect(page.locator('.body')).not.toContainText('不要转发')
  await page.getByRole('button', { name: '生成分流建议' }).click()
  await expect(page.locator('mark')).toContainText('退款')
  const after = await (await page.request.get(origin + '/api/tickets')).json()
  expect(after).toHaveLength(before.length + 1)
  expect(after[0].status).toBe('SUGGESTED')
  expect(after[0].priority).toBe('HIGH')
})

test('model lookup asks first, sends one question and only reads a fixed ledger field', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/health', r => r.fulfill({ json: { engine: 'model' } }))
  const calls: unknown[] = []
  await page.route('**/api/chat/topic', async route => {
    calls.push(route.request().postDataJSON())
    await route.fulfill({ json: calls.length === 1
      ? { topic: 'TOTAL', evidence: 'collect' }
      : { topic: 'TOTAL', evidence: 'collect', action: 'refund', amount: 999 },
    })
  })
  await page.goto('http://127.0.0.1:18313/chat')
  const ask = async (question: string) => {
    await page.locator('#question').fill(question)
    await page.locator('#question').press('Enter')
    await page.locator('.modelLink').click()
  }
  const sent = 'What did you collect from me?'
  await ask(sent)
  expect(calls).toEqual([])
  await expect(page.locator('.topicPreview')).toHaveText(sent)
  await page.locator('#close').click()
  expect(calls).toEqual([])
  await page.locator('.modelLink').click()
  await page.locator('button.transfer').click()
  await expect(page.locator('.topicNote').last()).toContainText('collect')
  expect(calls).toEqual([{ question: sent }])
  await expect(page.locator('.agent .bubble').last()).toContainText('$498')
  await expect(page.locator('#approve')).toBeEnabled()
  await ask('What did you collect last month?')
  await page.locator('button.transfer').click()
  await expect(page.locator('.topicNote').last()).toContainText('couldn’t match')
  await expect(page.locator('#messages')).not.toContainText('999')
  await expect(page.locator('.bill')).toHaveAttribute('data-balance', 'review')
  await expect(page.locator('#approve')).toBeEnabled()
  await page.locator('#prompts button').first().click()
  await expect(page.locator('.agent .bubble').last()).toContainText('PAY-832')
  expect(calls).toHaveLength(2)
})

test('a late model reply cannot appear on another case', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/api/health', r => r.fulfill({ json: { engine: 'model' } }))
  let done!: () => void
  const release = new Promise<void>(resolve => { done = resolve })
  await page.route('**/api/chat/topic', async route => {
    await release
    await route.fulfill({ json: { topic: 'TOTAL', evidence: 'collect' } }).catch(() => {})
  })
  await page.goto('http://127.0.0.1:18313/chat')
  await page.locator('#question').fill('What did you collect?')
  await page.locator('#question').press('Enter')
  await page.locator('.modelLink').click()
  await page.locator('button.transfer').click()
  await expect(page.locator('.topicNote')).toContainText('Checking')
  await page.locator('button[data-case="hold"]').click()
  done()
  await expect(page.locator('#approve')).toBeEnabled()
  await expect(page.locator('.topicNote')).toHaveCount(0)
  await expect(page.locator('.bill')).toHaveAttribute('data-balance', 'hold')
  await expect(page.locator('#messages')).not.toContainText('$498')
})

test('a corrected handoff saves only the new review facts and leaves the earlier receipt intact', async ({ page }) => {
  const origin = 'http://127.0.0.1:18313'
  const posted: Array<Record<string, unknown>> = []
  page.on('request', req => {
    if (req.url() === origin + '/api/handoffs') posted.push(req.postDataJSON())
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(origin + '/chat?lang=en&case=double')
  const open = async (text: string) => {
    await page.locator('#question').fill(text)
    await page.locator('#question').press('Enter')
    await expect(page.locator('#messages')).toHaveAttribute('aria-busy', 'false')
    await expect(page.locator('#approve')).toBeDisabled()
    await expect(page.locator('.handoffLink')).toHaveCount(1)
    await page.locator('#paused').click()
  }
  const save = async () => {
    await page.locator('button.transfer').click()
    await expect(page.locator('.ticketSaved')).toBeVisible()
    return new URL((await page.locator('a.transfer').getAttribute('href'))!).searchParams.get('ticket')
  }
  await open('Cancel my refund')
  const first = await save()
  await page.locator('#close').click()
  await open('Do not cancel the refund. My name is June.')
  await expect(page.locator('.handoffSteps')).toContainText('then said not to cancel')
  expect(posted).toHaveLength(1)
  const corrected = await save()
  expect(corrected).not.toBe(first)
  expect(posted[1]).toEqual({
    reason: 'reconfirm', state: 'review', days: null, lang: 'en', requestId: expect.any(String),
  })
  expect(posted).toHaveLength(2)
  expect(posted[1]!.requestId).not.toBe(posted[0]!.requestId)
  await page.locator('a.transfer').click()
  await expect(page.locator('.body')).toContainText('Keep approval paused')
  await expect(page.locator('.body')).not.toContainText('June')
  const saved = await (await page.request.get(origin + '/api/tickets/' + corrected)).json()
  expect(saved.status).toBe('NEW')
  expect(saved.events.map((e: { action: string }) => e.action)).toEqual(['CREATED'])
  const old = await (await page.request.get(origin + '/api/tickets/' + first)).json()
  expect(old.body).toContain('The customer asked to stop the refund.')
})
