/**
 * System API Schemas
 *
 * GET, POST /api/cron/process-payouts - Process pending payouts (cron job)
 * GET, POST /api/cron/cleanup-bookings - Cancel abandoned bookings and complete past sessions (cron job)
 * POST /api/email/booking-confirmation - Send booking confirmation email
 * POST /api/testing/trigger-confirmation - Trigger email for testing
 */

import { registry, z } from '../registry'
import { UUIDSchema, TimestampSchema, ErrorResponseSchema } from './common'

// ============================================================================
// Payout Processing Schemas
// ============================================================================

export const PayoutProcessResultSchema = z.object({
  booking_id: UUIDSchema,
  success: z.boolean(),
  payout_id: z.string().optional().openapi({
    description: 'Internal payout record ID (if successful)',
  }),
  stripe_transfer_id: z.string().optional().openapi({
    description: 'Stripe transfer ID (if successful)',
    example: 'tr_1234567890',
  }),
  error: z.string().optional().openapi({
    description: 'Error code (if failed)',
  }),
  error_details: z.string().optional().openapi({
    description: 'Detailed error message (if failed)',
  }),
}).openapi('PayoutProcessResult')

export const PayoutJobSummarySchema = z.object({
  started_at: TimestampSchema,
  completed_at: TimestampSchema,
  eligible_count: z.number().int().openapi({
    description: 'Number of sessions eligible for payout',
  }),
  processed_count: z.number().int().openapi({
    description: 'Number of payouts attempted',
  }),
  success_count: z.number().int().openapi({
    description: 'Number of successful payouts',
  }),
  failed_count: z.number().int().openapi({
    description: 'Number of failed payouts',
  }),
  skipped_count: z.number().int().openapi({
    description: 'Number of skipped payouts (already processed, etc.)',
  }),
  results: z.array(PayoutProcessResultSchema),
}).openapi('PayoutJobSummary')

// ============================================================================
// Email Schemas
// ============================================================================

export const BookingConfirmationRequestSchema = z.object({
  bookingId: UUIDSchema.openapi({
    description: 'Booking ID to send confirmation for',
  }),
}).openapi('BookingConfirmationRequest')

export const BookingConfirmationResponseSchema = z.object({
  success: z.boolean(),
  messageId: z.string().optional().openapi({
    description: 'Resend email message ID',
  }),
  error: z.string().optional(),
}).openapi('BookingConfirmationResponse')

// ============================================================================
// Testing Trigger Schema
// ============================================================================

export const TriggerConfirmationRequestSchema = z.object({
  bookingId: UUIDSchema.openapi({
    description: 'Booking ID to trigger confirmation for',
  }),
}).openapi('TriggerConfirmationRequest')

// ============================================================================
// Booking Cleanup Schemas
// ============================================================================

export const CleanupBookingsSummarySchema = z.object({
  started_at: TimestampSchema,
  completed_at: TimestampSchema,
  total_cleaned: z.number().int().openapi({
    description: 'Abandoned pending_payment bookings cancelled in this run',
  }),
  expired_24h_count: z.number().int().openapi({
    description: 'Cancelled because they were created more than 24 hours ago',
  }),
  session_passed_count: z.number().int().openapi({
    description: 'Cancelled because the session date had already passed',
  }),
  completed_count: z.number().int().openapi({
    description: 'Confirmed, paid bookings moved to completed in this run',
  }),
  errors: z.array(z.string()).optional().openapi({
    description: 'Failures of either job (present only when something failed)',
  }),
}).openapi('CleanupBookingsSummary')

export const CleanupBookingsResponseSchema = z.object({
  success: z.boolean(),
  summary: CleanupBookingsSummarySchema,
}).openapi('CleanupBookingsResponse')

// ============================================================================
// Register Paths
// ============================================================================

// GET, POST /api/cron/process-payouts
for (const method of ['get', 'post'] as const) {
  registry.registerPath({
    method,
    path: '/cron/process-payouts',
    summary: 'Process pending payouts',
    description: `
Processes payouts for completed mentoring sessions.

**Schedule:**
This endpoint is called daily by Vercel Cron at midnight UTC with GET. POST runs the same job.

**Payout Logic:**
1. Find all completed sessions that haven't been paid out
2. For each session, transfer 80% of payment to mentor's Stripe Connect account
3. Record the payout in the database
4. Handle failures gracefully (record in failed_payouts table)

**Requirements:**
- Must be authenticated with CRON_SECRET bearer token
- Only available in production/staging (blocked in development unless forced)

**Manual Trigger:**
Can be called manually for testing with the correct CRON_SECRET.
    `.trim(),
    tags: ['System'],
    security: [{ cronAuth: [] }],
    responses: {
      200: {
        description: 'Payout job completed',
        content: {
          'application/json': {
            schema: PayoutJobSummarySchema,
          },
        },
      },
      401: {
        description: 'Unauthorized - invalid or missing CRON_SECRET',
        content: {
          'application/json': {
            schema: ErrorResponseSchema,
          },
        },
      },
      500: {
        description: 'Internal server error',
        content: {
          'application/json': {
            schema: ErrorResponseSchema,
          },
        },
      },
    },
  })
}

// GET, POST /api/cron/cleanup-bookings
for (const method of ['get', 'post'] as const) {
  registry.registerPath({
    method,
    path: '/cron/cleanup-bookings',
    summary: 'Clean up bookings and complete past sessions',
    description: `
Hourly maintenance of booking lifecycle.

**Schedule:**
Called hourly by Vercel Cron with GET. POST runs the same job.

**Job 1: cancel abandoned bookings**
Cancels \`pending_payment\` bookings created more than 24 hours ago or whose session date has passed.

**Job 2: complete past sessions**
Sets \`status = completed\` and \`completed_at = now\` on \`confirmed\` bookings that have a succeeded transaction and whose end (\`session_date + duration_minutes\`) is more than 24 hours in the past. Already completed bookings are not touched again. Payouts run 24 hours after \`completed_at\`.

**Failure isolation:**
The jobs are independent: if one fails the other still runs, the response is 500 and \`summary.errors\` lists the failures.

**Requirements:**
- Must be authenticated with CRON_SECRET bearer token
    `.trim(),
    tags: ['System'],
    security: [{ cronAuth: [] }],
    responses: {
      200: {
        description: 'Both jobs completed',
        content: {
          'application/json': {
            schema: CleanupBookingsResponseSchema,
          },
        },
      },
      401: {
        description: 'Unauthorized - invalid or missing CRON_SECRET',
        content: {
          'application/json': {
            schema: ErrorResponseSchema,
          },
        },
      },
      500: {
        description: 'One or both jobs failed',
        content: {
          'application/json': {
            schema: CleanupBookingsResponseSchema,
          },
        },
      },
    },
  })
}

// POST /api/email/booking-confirmation
registry.registerPath({
  method: 'post',
  path: '/email/booking-confirmation',
  summary: 'Send booking confirmation email',
  description: `
Sends a booking confirmation email to both the student and mentor.

**Email Content:**
- Session date and time
- Mentor/student information
- Meeting link (if available)
- Calendar attachment (.ics file)

**Use Case:**
Called after a successful payment to notify both parties.

**Authentication:**
Uses X-API-Key header instead of session cookie.
In development, use "dev-api-key".
  `.trim(),
  tags: ['System'],
  security: [{ apiKeyAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: BookingConfirmationRequestSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Email sent successfully',
      content: {
        'application/json': {
          schema: BookingConfirmationResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request - missing bookingId',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized - invalid or missing X-API-Key',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Booking not found',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
    500: {
      description: 'Internal server error or email service error',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
  },
})

// POST /api/testing/trigger-confirmation
registry.registerPath({
  method: 'post',
  path: '/testing/trigger-confirmation',
  summary: 'Trigger confirmation email (QA testing)',
  description: `
Triggers a booking confirmation email for QA testing purposes.

**Environment:**
Only available in development and staging environments.
Returns 404 in production.

**Use Case:**
Allows QA team to test email functionality without going through the full payment flow.

**Authentication:**
Uses X-API-Key header. In development, use "dev-api-key".
  `.trim(),
  tags: ['System'],
  security: [{ apiKeyAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        'application/json': {
          schema: TriggerConfirmationRequestSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Email triggered successfully',
      content: {
        'application/json': {
          schema: BookingConfirmationResponseSchema,
        },
      },
    },
    400: {
      description: 'Bad request - missing bookingId',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
    401: {
      description: 'Unauthorized - invalid or missing X-API-Key',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
    404: {
      description: 'Not found - endpoint disabled in production OR booking not found',
      content: {
        'application/json': {
          schema: ErrorResponseSchema,
        },
      },
    },
  },
})

// Export types for use in route handlers
export type PayoutProcessResult = z.infer<typeof PayoutProcessResultSchema>
export type PayoutJobSummary = z.infer<typeof PayoutJobSummarySchema>
export type BookingConfirmationRequest = z.infer<typeof BookingConfirmationRequestSchema>
export type BookingConfirmationResponse = z.infer<typeof BookingConfirmationResponseSchema>
export type TriggerConfirmationRequest = z.infer<typeof TriggerConfirmationRequestSchema>
