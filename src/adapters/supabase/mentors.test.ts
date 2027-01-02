import { describe, expect, test } from 'bun:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import { fetchVerifiedMentors } from './mentors'

type Call = [string, ...unknown[]]

function createStub(rows: Array<Record<string, unknown>>) {
  const calls: Call[] = []
  const builder: Record<string, unknown> = {}
  const chain = (name: string) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return builder
  }
  for (const name of ['select', 'eq', 'contains', 'lte', 'order', 'limit', 'is', 'gt', 'or']) {
    builder[name] = chain(name)
  }
  builder.then = (resolve: (value: unknown) => unknown) =>
    resolve({ data: rows, error: null, count: rows.length })
  const client = {
    from: (table: string) => {
      calls.push(['from', table])
      return builder
    },
    rpc: (fn: string, args?: unknown) => {
      calls.push(['rpc', fn, args])
      return fn === 'get_all_unique_skills' ? Promise.resolve({ data: [], error: null }) : builder
    },
  }
  return { client: client as unknown as SupabaseClient<Database>, calls }
}

const row = (id: string, rating: number | null) => ({
  id,
  average_rating: rating,
  hourly_rate: 20,
  role: 'mentor',
  created_at: null,
})

describe('fetchVerifiedMentors max hourly rate', () => {
  test('applies lte on hourly_rate in the plain listing', async () => {
    const { client, calls } = createStub([row('a', 4)])
    await fetchVerifiedMentors(client, { keyword: '', skills: ['qa'], maxHourlyRate: 35, pageSize: 20 })
    expect(calls).toContainEqual(['lte', 'hourly_rate', 35])
    expect(calls).toContainEqual(['contains', 'specialties', ['qa']])
  })

  test('applies lte on hourly_rate in the keyword search', async () => {
    const { client, calls } = createStub([row('a', 4)])
    await fetchVerifiedMentors(client, { keyword: 'react', skills: [], maxHourlyRate: 0, pageSize: 20 })
    expect(calls).toContainEqual(['rpc', 'search_mentors_by_keyword', { search_keyword: 'react' }])
    expect(calls).toContainEqual(['lte', 'hourly_rate', 0])
  })

  test('does not filter when no limit is given', async () => {
    const { client, calls } = createStub([row('a', 4)])
    await fetchVerifiedMentors(client, { keyword: '', skills: [], pageSize: 20 })
    expect(calls.some(c => c[0] === 'lte')).toBe(false)
  })

  test('filters before the page size limit is applied', async () => {
    const { client, calls } = createStub([row('a', 4)])
    await fetchVerifiedMentors(client, { keyword: '', skills: [], maxHourlyRate: 35, pageSize: 20 })
    const lteAt = calls.findIndex(c => c[0] === 'lte')
    const limitAt = calls.findIndex(c => c[0] === 'limit')
    expect(lteAt).toBeGreaterThan(-1)
    expect(lteAt).toBeLessThan(limitAt)
  })

  test('builds the next cursor from the last row of the page, keeping null ratings', async () => {
    const rows = [row('a', 4), row('b', null), row('c', null)]
    const { client } = createStub(rows)
    const result = await fetchVerifiedMentors(client, { keyword: '', skills: [], pageSize: 2 })
    expect(result.hasNextPage).toBe(true)
    expect(result.mentors.map(m => m.id)).toEqual(['a', 'b'])
    expect(result.nextCursor).toBe('null:b')
  })
})
