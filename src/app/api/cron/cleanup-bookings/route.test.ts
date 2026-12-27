import { beforeEach, afterEach, describe, expect, mock, test } from 'bun:test'
import { NextRequest } from 'next/server'

const PENDING = [{ id: 'b1', created_at: '2020-01-01T00:00:00Z', session_date: '2020-01-02T00:00:00Z' }]
const DUE = [{ id: 'c1', session_date: '2020-01-01T00:00:00Z', duration_minutes: 60 }]

let pendingResult: { data: unknown; error: { message: string } | null }
let dueResult: { data: unknown; error: { message: string } | null }
let completeUpdateResult: { data: unknown; error: { message: string } | null }

const cancelIn = mock(async (_col: string, _ids: string[]) => ({ error: null }))
const cancelUpdate = mock((_payload: unknown) => ({ in: cancelIn }))
const completeSelect = mock(async () => completeUpdateResult)
const completeEq = mock(() => ({ select: completeSelect }))
const completeIn = mock((_col: string, _ids: string[]) => ({ eq: completeEq }))
const completeUpdate = mock((_payload: unknown) => ({ in: completeIn }))

const select = mock((columns: string) => {
  if (columns.includes('transactions')) {
    const builder = {
      eq: () => builder,
      lt: async () => dueResult,
    }
    return builder
  }
  return { eq: async () => pendingResult }
})
const update = mock((payload: { status: string }) =>
  payload.status === 'completed' ? completeUpdate(payload) : cancelUpdate(payload)
)
const from = mock(() => ({ select, update }))
const createClient = mock(() => ({ from }))

mock.module('@supabase/supabase-js', () => ({ createClient }))

const { GET, POST } = await import('./route')

const URL_ = 'http://localhost/api/cron/cleanup-bookings'
const env = process.env as Record<string, string | undefined>
const KEYS = ['CRON_SECRET', 'NODE_ENV', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
let original: Record<string, string | undefined>

function request(method: string, authorization?: string) {
  return new NextRequest(URL_, {
    method,
    headers: authorization ? { authorization } : {},
  })
}

beforeEach(() => {
  original = Object.fromEntries(KEYS.map(k => [k, env[k]]))
  env.CRON_SECRET = 'test-secret'
  env.NODE_ENV = 'production'
  env.NEXT_PUBLIC_SUPABASE_URL = 'http://supabase.test'
  env.SUPABASE_SERVICE_ROLE_KEY = 'service-key'
  pendingResult = { data: PENDING, error: null }
  dueResult = { data: DUE, error: null }
  completeUpdateResult = { data: [{ id: 'c1' }], error: null }
  for (const m of [cancelIn, cancelUpdate, completeSelect, completeEq, completeIn, completeUpdate, update, select, from, createClient]) m.mockClear()
})

afterEach(() => {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete env[key]
    else env[key] = value
  }
})

describe('cleanup-bookings cron', () => {
  test('GET without authorization is rejected and does not touch the database', async () => {
    const res = await GET(request('GET'))
    expect(res.status).toBe(401)
    expect(createClient).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })

  test('GET with a wrong secret is rejected and does not touch the database', async () => {
    const res = await GET(request('GET', 'Bearer wrong'))
    expect(res.status).toBe(401)
    expect(createClient).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })

  test('GET fails closed when CRON_SECRET is missing', async () => {
    delete env.CRON_SECRET
    const res = await GET(request('GET', 'Bearer undefined'))
    expect(res.status).toBe(500)
    expect(createClient).not.toHaveBeenCalled()
  })

  test('GET with the right secret cancels abandoned bookings and completes past sessions', async () => {
    const res = await GET(request('GET', 'Bearer test-secret'))
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(cancelUpdate).toHaveBeenCalledTimes(1)
    expect(cancelIn).toHaveBeenCalledWith('id', ['b1'])
    expect(completeIn).toHaveBeenCalledWith('id', ['c1'])
    expect(completeEq).toHaveBeenCalledWith('status', 'confirmed')
    expect(body.summary.total_cleaned).toBe(1)
    expect(body.summary.completed_count).toBe(1)
  })

  test('POST with the right secret still runs both jobs', async () => {
    const res = await POST(request('POST', 'Bearer test-secret'))
    expect(res.status).toBe(200)
    expect(cancelUpdate).toHaveBeenCalledTimes(1)
    expect(completeUpdate).toHaveBeenCalledTimes(1)
  })

  test('a failure cancelling bookings does not stop the completion job', async () => {
    pendingResult = { data: null, error: { message: 'pending boom' } }
    const res = await GET(request('GET', 'Bearer test-secret'))
    const body = await res.json()
    expect(res.status).toBe(500)
    expect(body.success).toBe(false)
    expect(body.summary.completed_count).toBe(1)
    expect(body.summary.errors).toEqual(['Fetch error: pending boom'])
    expect(completeUpdate).toHaveBeenCalledTimes(1)
  })

  test('a failure completing sessions does not hide the cancelled bookings', async () => {
    dueResult = { data: null, error: { message: 'due boom' } }
    const res = await GET(request('GET', 'Bearer test-secret'))
    const body = await res.json()
    expect(res.status).toBe(500)
    expect(body.success).toBe(false)
    expect(body.summary.total_cleaned).toBe(1)
    expect(body.summary.errors).toEqual(['Fetch error: due boom'])
    expect(cancelUpdate).toHaveBeenCalledTimes(1)
  })
})
