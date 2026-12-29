import { beforeEach, describe, expect, mock, test } from 'bun:test'

interface QueryResult {
  data: unknown
  error: { message: string } | null
}

const results: Record<string, QueryResult> = {}
const inserts: Array<{ table: string; payload: unknown }> = []

function builder(table: string) {
  const chain: Record<string, unknown> = {}
  const passthrough = () => chain
  for (const method of ['select', 'eq', 'lt', 'not', 'in']) chain[method] = passthrough
  chain.insert = (payload: unknown) => {
    inserts.push({ table, payload })
    return chain
  }
  chain.single = () => Promise.resolve(results[`${table}:insert`] ?? { data: { id: 'payout-1' }, error: null })
  chain.then = (resolve: (value: QueryResult) => unknown) =>
    Promise.resolve(results[table] ?? { data: [], error: null }).then(resolve)
  return chain
}

mock.module('@supabase/supabase-js', () => ({
  createClient: () => ({ from: (table: string) => builder(table) }),
}))

const transfersCreate = mock(async (_params: unknown, _options?: unknown) => ({ id: 'tr_1' }))
mock.module('@/lib/stripe/server', () => ({ stripe: { transfers: { create: transfersCreate } } }))

const service = await import('./payout-service')

const env = process.env as Record<string, string | undefined>

function booking(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1',
    mentor_id: 'm1',
    completed_at: '2026-01-01T00:00:00Z',
    transactions: { id: 't1', net_amount: 50, status: 'succeeded' },
    profiles: { stripe_accounts: { stripe_account_id: 'acct_1', payouts_enabled: true } },
    ...overrides,
  }
}

beforeEach(() => {
  env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321'
  env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test'
  for (const key of Object.keys(results)) delete results[key]
  inserts.length = 0
  transfersCreate.mockClear()
})

describe('findEligiblePayouts', () => {
  test('reads one-to-one embeds returned as objects', async () => {
    results.bookings = { data: [booking()], error: null }

    const eligible = await service.findEligiblePayouts()

    expect(eligible).toEqual([
      {
        booking_id: 'b1',
        transaction_id: 't1',
        mentor_id: 'm1',
        net_amount: 50,
        stripe_account_id: 'acct_1',
        payouts_enabled: true,
      },
    ])
  })

  test('keeps a booking with a null stripe account so it is recorded as a failure', async () => {
    results.bookings = { data: [booking({ profiles: { stripe_accounts: null } })], error: null }

    const eligible = await service.findEligiblePayouts()

    expect(eligible).toHaveLength(1)
    expect(eligible[0]).toMatchObject({ stripe_account_id: '', payouts_enabled: false })
  })

  test('skips transactions already present in payout_items', async () => {
    results.bookings = { data: [booking()], error: null }
    results.payout_items = { data: [{ transaction_id: 't1' }], error: null }

    expect(await service.findEligiblePayouts()).toEqual([])
  })

  test('throws when the bookings query fails', async () => {
    results.bookings = { data: null, error: { message: 'boom' } }

    await expect(service.findEligiblePayouts()).rejects.toBeDefined()
  })

  test('throws when the payout_items lookup fails instead of treating nothing as paid', async () => {
    results.bookings = { data: [booking()], error: null }
    results.payout_items = { data: null, error: { message: 'lookup failed' } }

    await expect(service.findEligiblePayouts()).rejects.toBeDefined()
  })
})

describe('processPayouts', () => {
  test('rejects instead of reporting zero eligible when the eligibility query fails', async () => {
    results.bookings = { data: null, error: { message: 'boom' } }

    await expect(service.processPayouts()).rejects.toBeDefined()
    expect(transfersCreate).not.toHaveBeenCalled()
  })
})

describe('processPayout', () => {
  const eligible = {
    booking_id: 'b1',
    transaction_id: 't1',
    mentor_id: 'm1',
    net_amount: 50,
    stripe_account_id: 'acct_1',
    payouts_enabled: true,
  }

  test('creates the transfer with an idempotency key derived from the transaction', async () => {
    const result = await service.processPayout(eligible)

    expect(result.success).toBe(true)
    expect(transfersCreate).toHaveBeenCalledTimes(1)
    const [params, options] = transfersCreate.mock.calls[0]
    expect(params).toMatchObject({ amount: 5000, destination: 'acct_1' })
    expect(options).toEqual({ idempotencyKey: 'payout-transfer-t1' })
  })
})
