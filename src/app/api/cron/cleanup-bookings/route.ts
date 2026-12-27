/**
 * Cron Job: Cleanup Abandoned Bookings
 *
 * Triggered hourly by Vercel Cron. Runs two independent jobs:
 * 1. Cancels `pending_payment` bookings created more than 24 hours ago
 *    or whose session_date has already passed
 * 2. Completes `confirmed` bookings with a succeeded transaction whose
 *    session ended more than 24 hours ago
 *
 * Security: Requires CRON_SECRET authorization header
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/supabase'
import { completePastSessions, type CompletedSession } from '@/lib/bookings/complete-past-sessions'

// Service role client for cron job (bypasses RLS)
function getServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('Missing Supabase environment variables for service role')
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

interface CleanupResult {
  id: string
  reason: 'expired_24h' | 'session_passed'
  created_at: string
  session_date: string
}

interface CleanupSummary {
  started_at: string
  completed_at: string
  total_cleaned: number
  expired_24h_count: number
  session_passed_count: number
  completed_count: number
  results: CleanupResult[]
  completed_results: CompletedSession[]
  errors: string[]
}

async function cancelAbandonedBookings(
  supabase: ReturnType<typeof getServiceClient>,
  summary: CleanupSummary
) {
  const now = new Date()
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)

  const { data: pendingBookings, error: fetchError } = await supabase
    .from('bookings')
    .select('id, created_at, session_date')
    .eq('status', 'pending_payment')

  if (fetchError) {
    console.error('[CronCleanup] Error fetching bookings:', fetchError)
    throw new Error(`Fetch error: ${fetchError.message}`)
  }

  if (!pendingBookings || pendingBookings.length === 0) {
    console.log('[CronCleanup] No pending bookings to clean up')
    return
  }

  console.log(`[CronCleanup] Found ${pendingBookings.length} pending bookings to evaluate`)

  const toCancel: { id: string; reason: 'expired_24h' | 'session_passed' }[] = []
  const results: CleanupResult[] = []

  for (const booking of pendingBookings) {
    if (!booking.created_at) continue

    const createdAt = new Date(booking.created_at)
    const sessionDate = new Date(booking.session_date)
    const reason = sessionDate < now ? 'session_passed' : createdAt < twentyFourHoursAgo ? 'expired_24h' : null
    if (!reason) continue

    toCancel.push({ id: booking.id, reason })
    results.push({
      id: booking.id,
      reason,
      created_at: booking.created_at,
      session_date: booking.session_date,
    })
  }

  if (toCancel.length === 0) {
    console.log('[CronCleanup] No bookings require cleanup')
    return
  }

  console.log(`[CronCleanup] Cancelling ${toCancel.length} bookings`)

  const { error: updateError } = await supabase
    .from('bookings')
    .update({
      status: 'cancelled',
      notes: 'Auto-cancelled: payment not completed within time limit',
    })
    .in(
      'id',
      toCancel.map(b => b.id)
    )

  if (updateError) {
    console.error('[CronCleanup] Error cancelling bookings:', updateError)
    throw new Error(`Update error: ${updateError.message}`)
  }

  summary.results = results
  summary.session_passed_count = results.filter(r => r.reason === 'session_passed').length
  summary.expired_24h_count = results.filter(r => r.reason === 'expired_24h').length
  summary.total_cleaned = toCancel.length
}

/**
 * GET and POST /api/cron/cleanup-bookings
 *
 * Vercel Cron calls GET (hourly); POST remains for manual runs.
 * Both require the CRON_SECRET bearer token.
 */
async function handler(request: NextRequest) {
  // Verify authorization
  const authHeader = request.headers.get('authorization')
  const cronSecret = process.env.CRON_SECRET

  // In development, allow requests without secret
  const isDev = process.env.NODE_ENV === 'development'

  if (!isDev) {
    if (!cronSecret) {
      console.error('[CronCleanup] CRON_SECRET not configured')
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      )
    }

    if (authHeader !== `Bearer ${cronSecret}`) {
      console.warn('[CronCleanup] Unauthorized request attempt')
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }
  }

  const summary: CleanupSummary = {
    started_at: new Date().toISOString(),
    completed_at: '',
    total_cleaned: 0,
    expired_24h_count: 0,
    session_passed_count: 0,
    completed_count: 0,
    results: [],
    completed_results: [],
    errors: [],
  }

  console.log('[CronCleanup] Starting booking cleanup job')

  let supabase: ReturnType<typeof getServiceClient>
  try {
    supabase = getServiceClient()
  } catch (error) {
    console.error('[CronCleanup] Job failed:', error)
    summary.completed_at = new Date().toISOString()
    summary.errors.push(error instanceof Error ? error.message : 'Unknown error')
    return NextResponse.json(
      {
        success: false,
        error: 'Booking cleanup failed',
        details: error instanceof Error ? error.message : 'Unknown error',
        summary,
      },
      { status: 500 }
    )
  }

  try {
    await cancelAbandonedBookings(supabase, summary)
  } catch (error) {
    console.error('[CronCleanup] Cancel job failed:', error)
    summary.errors.push(error instanceof Error ? error.message : 'Unknown error')
  }

  try {
    const { completed } = await completePastSessions(supabase)
    summary.completed_count = completed.length
    summary.completed_results = completed
  } catch (error) {
    console.error('[CronCleanup] Complete job failed:', error)
    summary.errors.push(error instanceof Error ? error.message : 'Unknown error')
  }

  summary.completed_at = new Date().toISOString()
  const success = summary.errors.length === 0

  console.log('[CronCleanup] Job finished:', {
    success,
    cancelled: summary.total_cleaned,
    completed: summary.completed_count,
  })

  return NextResponse.json(
    {
      success,
      summary: {
        started_at: summary.started_at,
        completed_at: summary.completed_at,
        total_cleaned: summary.total_cleaned,
        expired_24h_count: summary.expired_24h_count,
        session_passed_count: summary.session_passed_count,
        completed_count: summary.completed_count,
        ...(!success && { errors: summary.errors }),
      },
      ...(isDev && { results: summary.results, completed_results: summary.completed_results }),
    },
    { status: success ? 200 : 500 }
  )
}

export const GET = handler
export const POST = handler
