import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const jar = fileURLToPath(new URL('../../target/triage-desk.jar', import.meta.url))

// Each test has its own working directory. Use the JAR's file database, not the
// in-memory database of the shared Playwright server.
async function runDesk<T>(cwd: string, run: (api: string) => Promise<T>) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(SPRING_|SERVER_|TRIAGE_|JAVA_TOOL_OPTIONS|JDK_JAVA_OPTIONS|_JAVA_OPTIONS)/i.test(key)))
  const child = spawn('java', ['-jar', jar, '--server.address=127.0.0.1', '--server.port=0',
    '--spring.output.ansi.enabled=never', '--triage.model.base-url='], {
    cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  })
  const closed = new Promise<void>(resolve => child.once('close', () => resolve()))
  let log = ''
  const ready = new Promise<string>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', () => reject(new Error('Desk stopped during startup\n' + log)))
    child.stderr.on('data', data => { log += data })
    child.stdout.on('data', data => {
      log += data
      const port = log.match(/Tomcat started on port (\d+)/)?.[1]
      if (port) resolve('http://127.0.0.1:' + port + '/api')
    })
  })
  const timer = setTimeout(() => child.kill('SIGKILL'), 40_000)
  try {
    return await run(await ready)
  } finally {
    clearTimeout(timer)
    // Skip Spring shutdown and H2's normal close-time flush.
    child.kill('SIGKILL')
    await closed
  }
}

test('a successful review and its handoff receipt survive an abrupt exit', async ({ request }, info) => {
  test.setTimeout(95_000)
  const cwd = info.outputPath('desk')
  await mkdir(cwd, { recursive: true })
  const handoff = { requestId: randomUUID(), lang: 'zh', state: 'requested', reason: 'late', days: 5 }
  const review = { reviewer: 'Alex', category: 'BILLING', priority: 'URGENT', note: '已核对账单' }

  const response = await runDesk(cwd, async api => {
    const opened = await request.post(api + '/handoffs', { data: handoff, failOnStatusCode: true })
    const ticket = await opened.json()
    const url = api + '/tickets/' + ticket.id
    const suggestion = await request.post(url + '/suggest', {
      data: { version: ticket.version }, failOnStatusCode: true
    })
    const { version } = await suggestion.json()
    return request.post(url + '/review', { data: { version, ...review }, failOnStatusCode: true })
  })

  const saved = await response.json()
  expect(saved).toMatchObject({ status: 'REVIEWED', version: 2, review })
  expect(saved.events).toHaveLength(3)
  await runDesk(cwd, async api => {
    const restored = await request.get(api + '/tickets/' + saved.id)
    expect(restored.status()).toBe(200)
    expect(await restored.json()).toEqual(saved)
    const retried = await request.post(api + '/handoffs', { data: handoff })
    expect(retried.status()).toBe(200)
    expect(await retried.json()).toEqual(saved)
    expect(await (await request.get(api + '/tickets')).json()).toHaveLength(1)
  })
})
