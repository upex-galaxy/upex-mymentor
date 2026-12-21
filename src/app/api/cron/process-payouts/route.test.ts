import { beforeEach, afterEach, describe, expect, mock, test } from 'bun:test'
import { NextRequest } from 'next/server'

const processPayouts = mock(async () => ({
  started_at: 's',
  completed_at: 'c',
  eligible_count: 1,
  processed_count: 1,
  success_count: 1,
  failed_count: 0,
  skipped_count: 0,
  results: [],
}))

mock.module('@/lib/payments/payout-service', () => ({ processPayouts }))

const { GET, POST } = await import('./route')

const URL_ = 'http://localhost/api/cron/process-payouts'
const env = process.env as Record<string, string | undefined>
let original: Record<string, string | undefined>

function request(method: string, authorization?: string) {
  return new NextRequest(URL_, {
    method,
    headers: authorization ? { authorization } : {},
  })
}

beforeEach(() => {
  original = { CRON_SECRET: env.CRON_SECRET, NODE_ENV: env.NODE_ENV }
  env.CRON_SECRET = 'test-secret'
  env.NODE_ENV = 'production'
  processPayouts.mockClear()
})

afterEach(() => {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete env[key]
    else env[key] = value
  }
})

describe('process-payouts cron', () => {
  test('GET without authorization is rejected and runs nothing', async () => {
    const res = await GET(request('GET'))
    expect(res.status).toBe(401)
    expect(processPayouts).not.toHaveBeenCalled()
  })

  test('GET with a wrong secret is rejected and runs nothing', async () => {
    const res = await GET(request('GET', 'Bearer wrong'))
    expect(res.status).toBe(401)
    expect(processPayouts).not.toHaveBeenCalled()
  })

  test('GET fails closed when CRON_SECRET is missing', async () => {
    delete env.CRON_SECRET
    const res = await GET(request('GET', 'Bearer undefined'))
    expect(res.status).toBe(500)
    expect(processPayouts).not.toHaveBeenCalled()
  })

  test('GET with the right secret runs the job', async () => {
    const res = await GET(request('GET', 'Bearer test-secret'))
    expect(res.status).toBe(200)
    expect(processPayouts).toHaveBeenCalledTimes(1)
  })

  test('POST with the right secret still runs the job', async () => {
    const res = await POST(request('POST', 'Bearer test-secret'))
    expect(res.status).toBe(200)
    expect(processPayouts).toHaveBeenCalledTimes(1)
  })
})
