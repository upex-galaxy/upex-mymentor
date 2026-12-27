import { describe, expect, mock, test } from 'bun:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import { completePastSessions } from './complete-past-sessions'

const NOW = new Date('2026-06-10T12:00:00.000Z')
const HOUR = 60 * 60 * 1000

interface Row {
  id: string
  session_date: string
  duration_minutes: number
}

function row(id: string, endedHoursAgo: number, durationMinutes = 60): Row {
  const end = NOW.getTime() - endedHoursAgo * HOUR
  return {
    id,
    session_date: new Date(end - durationMinutes * 60 * 1000).toISOString(),
    duration_minutes: durationMinutes,
  }
}

function fakeClient(options: {
  rows: Row[]
  updatedIds?: string[]
  fetchError?: string
  updateError?: string
}) {
  const filters: Array<[string, string, unknown]> = []
  const updatePayload = mock((_: unknown) => undefined)

  const selectBuilder: Record<string, unknown> = {}
  selectBuilder.eq = (col: string, val: unknown) => {
    filters.push(['eq', col, val])
    return selectBuilder
  }
  selectBuilder.lt = (col: string, val: unknown) => {
    filters.push(['lt', col, val])
    return Promise.resolve({
      data: options.fetchError ? null : options.rows,
      error: options.fetchError ? { message: options.fetchError } : null,
    })
  }

  const updateBuilder: Record<string, unknown> = {}
  updateBuilder.in = (col: string, val: unknown) => {
    filters.push(['in', col, val])
    return updateBuilder
  }
  updateBuilder.eq = (col: string, val: unknown) => {
    filters.push(['update-eq', col, val])
    return updateBuilder
  }
  updateBuilder.select = () =>
    Promise.resolve({
      data: options.updateError
        ? null
        : (options.updatedIds ?? []).map(id => ({ id })),
      error: options.updateError ? { message: options.updateError } : null,
    })

  const client = {
    from: () => ({
      select: () => selectBuilder,
      update: (payload: unknown) => {
        updatePayload(payload)
        return updateBuilder
      },
    }),
  } as unknown as SupabaseClient<Database>

  return { client, filters, updatePayload }
}

describe('completePastSessions', () => {
  test('completes confirmed paid sessions that ended more than 24 hours ago', async () => {
    const { client, filters, updatePayload } = fakeClient({
      rows: [row('b1', 30), row('b2', 25, 90)],
      updatedIds: ['b1', 'b2'],
    })

    const { completed } = await completePastSessions(client, NOW)

    expect(completed.map(c => c.id)).toEqual(['b1', 'b2'])
    expect(updatePayload).toHaveBeenCalledWith({
      status: 'completed',
      completed_at: NOW.toISOString(),
    })
    expect(filters).toContainEqual(['in', 'id', ['b1', 'b2']])
  })

  test('only reads confirmed bookings with a succeeded transaction', async () => {
    const { client, filters } = fakeClient({ rows: [] })

    await completePastSessions(client, NOW)

    expect(filters).toContainEqual(['eq', 'status', 'confirmed'])
    expect(filters).toContainEqual(['eq', 'transactions.status', 'succeeded'])
  })

  test('leaves sessions that ended less than 24 hours ago or have not ended', async () => {
    const { client, updatePayload } = fakeClient({
      rows: [row('recent', 23), row('future', -2), row('long-session', 24.5, 60)],
      updatedIds: ['long-session'],
    })

    const { completed } = await completePastSessions(client, NOW)

    expect(completed.map(c => c.id)).toEqual(['long-session'])
    expect(updatePayload).toHaveBeenCalledTimes(1)
  })

  test('uses session end, not start, so a long session started over 24 hours ago may stay confirmed', async () => {
    const startedLongAgo: Row = {
      id: 'still-in-grace',
      session_date: new Date(NOW.getTime() - 25 * HOUR).toISOString(),
      duration_minutes: 180,
    }
    const { client, updatePayload } = fakeClient({ rows: [startedLongAgo] })

    const { completed } = await completePastSessions(client, NOW)

    expect(completed).toEqual([])
    expect(updatePayload).not.toHaveBeenCalled()
  })

  test('does not update anything when nothing is due', async () => {
    const { client, updatePayload } = fakeClient({ rows: [] })

    const { completed } = await completePastSessions(client, NOW)

    expect(completed).toEqual([])
    expect(updatePayload).not.toHaveBeenCalled()
  })

  test('is idempotent: the update itself filters on confirmed and already completed rows are not reported', async () => {
    const { client, filters } = fakeClient({
      rows: [row('b1', 30), row('raced', 30)],
      updatedIds: ['b1'],
    })

    const { completed } = await completePastSessions(client, NOW)

    expect(filters).toContainEqual(['update-eq', 'status', 'confirmed'])
    expect(completed.map(c => c.id)).toEqual(['b1'])
  })

  test('throws when the fetch fails', async () => {
    const { client } = fakeClient({ rows: [], fetchError: 'boom' })
    await expect(completePastSessions(client, NOW)).rejects.toThrow('Fetch error: boom')
  })

  test('throws when the update fails', async () => {
    const { client } = fakeClient({ rows: [row('b1', 30)], updateError: 'nope' })
    await expect(completePastSessions(client, NOW)).rejects.toThrow('Update error: nope')
  })
})
