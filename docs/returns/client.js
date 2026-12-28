// Live credentials only travel to this origin. The Pages build never calls the API.
import { createPracticeStore } from './sandbox.js'

export const sandbox = location.hostname.endsWith('.github.io')
  || !['/returns/', '/returns/index.html'].includes(location.pathname)

export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
  return [0, 8, 12, 16, 20].map((low, i) => hex.slice(low, [8, 12, 16, 20, 32][i])).join('-')
}

function problem(status, message, code) {
  return Object.assign(new Error(message), { status, code })
}

const practice = sandbox ? createPracticeStore({ newId, newToken, problem }) : null
export const demoStaff = practice?.staff ?? ''
export const samples = practice?.samples ?? []
export const demoCode = orderId => practice?.code(orderId) ?? ''
export const resetDemo = () => practice?.reset()

function id(value) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)) {
    throw problem(400, 'Invalid identifier.', 'INVALID_ID')
  }
  return value
}

async function request(path, token, payload) {
  if (practice) return practice.call(path, token, payload)
  if (path !== '/health' && !/^[A-Za-z0-9_-]{32,240}$/.test(token ?? '')) {
    throw problem(401, 'Check the access code.', 'UNAUTHORIZED')
  }
  const headers = { Accept: 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  if (payload) headers['Content-Type'] = 'application/json'
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch('/api/returns' + path, {
      method: payload ? 'POST' : 'GET',
      headers,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: controller.signal,
      cache: 'no-store',
      redirect: 'error',
      mode: 'same-origin',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    const data = await response.json().catch(() => null)
    if (!response.ok) {
      throw problem(response.status, data?.message || data?.detail || 'The request failed.', data?.code)
    }
    if (!data || typeof data !== 'object') throw problem(502, 'Invalid service response.', 'INVALID_RESPONSE')
    return data
  } catch (error) {
    if (typeof error.status === 'number') throw error
    throw problem(0, 'Connection lost. Refresh before trying again.', 'NETWORK')
  } finally {
    clearTimeout(timer)
  }
}

function query(q, offset, exactOrderId, filter = 'all') {
  const params = new URLSearchParams({ q: q.trim(), offset: String(offset) })
  if (exactOrderId) params.set('exactOrderId', id(exactOrderId))
  if (filter && filter !== 'all') params.set('queue', filter === 'closed' ? 'closed' : 'staff')
  return '?' + params
}
export const health = () => request('/health')
export const mine = token => request('/mine', token)
export const apply = (token, body) => request('/mine/cases', token, body)
export const buyerAction = (token, body) => request('/mine/actions', token, body)
export const orders = (token, q = '', offset = 0, exactOrderId = '') =>
  request('/orders' + query(q, offset, exactOrderId), token)
export const register = (token, body) => request('/orders', token, body)
export const rotate = (token, orderId, body) => request('/orders/' + id(orderId) + '/access', token, body)
export const cases = (token, q = '', offset = 0, exactOrderId = '', filter = 'all') =>
  request('/cases' + query(q, offset, exactOrderId, filter), token)
export const getCase = (token, caseId) => request('/cases/' + id(caseId), token)
export const staffAction = (token, caseId, body) => request('/cases/' + id(caseId) + '/actions', token, body)
export const storeOrders = token => request('/store/orders', token)
export const importOrder = (token, body) => request('/store/import', token, body)
export const storeAction = (token, caseId, body) => request('/cases/' + id(caseId) + '/store', token, body)
