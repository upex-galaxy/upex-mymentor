import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'

const GRACE_PERIOD_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

export interface CompletedSession {
  id: string
  session_end: string
}

export interface CompletePastSessionsResult {
  completed: CompletedSession[]
}

export async function completePastSessions(
  supabase: SupabaseClient<Database>,
  now: Date = new Date()
): Promise<CompletePastSessionsResult> {
  const cutoff = new Date(now.getTime() - GRACE_PERIOD_MS)

  const { data, error } = await supabase
    .from('bookings')
    .select('id, session_date, duration_minutes, transactions!inner(status)')
    .eq('status', 'confirmed')
    .eq('transactions.status', 'succeeded')
    .lt('session_date', cutoff.toISOString())

  if (error) {
    throw new Error(`Fetch error: ${error.message}`)
  }

  const due: CompletedSession[] = []

  for (const booking of data ?? []) {
    const sessionEnd = new Date(
      new Date(booking.session_date).getTime() + booking.duration_minutes * MINUTE_MS
    )
    if (Number.isNaN(sessionEnd.getTime()) || sessionEnd >= cutoff) continue
    due.push({ id: booking.id, session_end: sessionEnd.toISOString() })
  }

  if (due.length === 0) {
    return { completed: [] }
  }

  const { data: updated, error: updateError } = await supabase
    .from('bookings')
    .update({ status: 'completed', completed_at: now.toISOString() })
    .in(
      'id',
      due.map(b => b.id)
    )
    .eq('status', 'confirmed')
    .select('id')

  if (updateError) {
    throw new Error(`Update error: ${updateError.message}`)
  }

  const updatedIds = new Set((updated ?? []).map(row => row.id))

  return { completed: due.filter(b => updatedIds.has(b.id)) }
}
