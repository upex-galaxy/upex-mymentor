import { beforeEach, afterEach, describe, expect, mock, test } from 'bun:test'
import { NextRequest } from 'next/server'

const updateIn = mock(async () => ({ error: null }))
const update = mock(() => ({ in: updateIn }))
const eq = mock(async () => ({
  data: [{ id: 'b1', created_at: '2020-01-01T00:00:00Z', session_date: '2020-01-02T00:00:00Z' }],
  error: null,
}))
const select = mock(() => ({ eq }))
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
  for (const m of [updateIn, update, eq, select, from, createClient]) m.mockClear()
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

  test('GET with the right secret runs the cleanup', async () => {
    const res = await GET(request('GET', 'Bearer test-secret'))
    expect(res.status).toBe(200)
    expect(update).toHaveBeenCalledTimes(1)
    expect(updateIn).toHaveBeenCalledWith('id', ['b1'])
  })

  test('POST with the right secret still runs the cleanup', async () => {
    const res = await POST(request('POST', 'Bearer test-secret'))
    expect(res.status).toBe(200)
    expect(update).toHaveBeenCalledTimes(1)
  })
})
