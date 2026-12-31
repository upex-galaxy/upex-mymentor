import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dir, '../../..')
const files = [
  'src/components/payments/connect-bank-account-card.tsx',
  'src/components/payments/stripe-connect-status-badge.tsx',
  'src/components/auth/forgot-password-form.tsx',
  'src/components/auth/password-strength.tsx',
  'src/components/profile/basic-profile-form.tsx',
  'src/components/profile/mentor-profile-form.tsx',
  'src/components/profile/skills-input.tsx',
  'src/app/(main)/review/submit/page.tsx',
  'src/components/reviews/rating-breakdown.tsx',
  'src/components/reviews/rating-display.tsx',
  'src/components/reviews/review-card.tsx',
  'src/components/reviews/review-form.tsx',
  'src/components/reviews/star-rating-input.tsx',
  'src/app/(minimal)/login/page.tsx',
  'src/components/auth/signup-form.tsx',
  'src/components/auth/password-input.tsx',
  'src/app/(main)/how-it-works/page.tsx',
  'src/app/(minimal)/api-docu/auth-info-panel.tsx',
  'src/app/(main)/dashboard/messages/page.tsx',
  'src/components/messaging/message-composer-modal.tsx',
  'src/app/(minimal)/checkout/[bookingId]/page.tsx',
  'src/app/(minimal)/checkout/cancel/page.tsx',
  'src/app/(minimal)/checkout/resume/page.tsx',
  'src/app/(minimal)/checkout/success/page.tsx',
  'src/app/not-found.tsx',
  'src/app/(main)/students/[id]/not-found.tsx',
  'src/app/(main)/mentors/[id]/not-found.tsx',
  'src/app/(main)/mentors/[id]/page.tsx',
  'src/app/(main)/mentors/[id]/book/page.tsx',
  'src/app/(main)/dashboard/page.tsx',
  'src/app/(main)/dashboard/sessions/page.tsx',
  'src/app/(main)/dashboard/payouts/page.tsx',
  'src/app/(main)/dashboard/settings/communication/page.tsx',
  'src/app/(main)/dashboard/mentor/availability/page.tsx',
  'src/components/sessions/session-card.tsx',
  'src/components/settings/communication-preferences.tsx',
  'src/app/(main)/mentors/page.tsx',
  'src/app/(main)/profile/edit/page.tsx',
  'src/app/(main)/profile/page.tsx',
  'src/app/(main)/students/[id]/page.tsx',
  'src/app/(minimal)/password-reset/confirm/page.tsx',
  'src/app/(minimal)/password-reset/page.tsx',
  'src/app/(minimal)/signup/page.tsx',
  'src/components/landing/hero.tsx',
  'src/components/admin/application-detail.tsx',
  'src/components/admin/status-badge.tsx',
  'src/components/booking/channel-selector.tsx',
  'src/components/mentors/mentor-card.tsx',
  'src/components/sessions/cancel-session-modal.tsx',
  'src/components/ui/toast.tsx',
]
const brandFiles = [
  'src/app/not-found.tsx',
  'src/app/(main)/students/[id]/not-found.tsx',
  'src/app/(main)/mentors/[id]/not-found.tsx',
  'src/app/(main)/mentors/[id]/page.tsx',
  'src/app/(main)/mentors/[id]/book/page.tsx',
  'src/app/(main)/dashboard/page.tsx',
  'src/app/(main)/dashboard/sessions/page.tsx',
  'src/app/(main)/dashboard/payouts/page.tsx',
  'src/app/(main)/dashboard/settings/communication/page.tsx',
  'src/app/(main)/dashboard/mentor/availability/page.tsx',
  'src/components/sessions/session-card.tsx',
  'src/components/settings/communication-preferences.tsx',
  'src/app/(main)/mentors/page.tsx',
  'src/app/(main)/profile/edit/page.tsx',
  'src/app/(main)/profile/page.tsx',
  'src/app/(main)/students/[id]/page.tsx',
  'src/app/(minimal)/login/page.tsx',
  'src/app/(minimal)/password-reset/confirm/page.tsx',
  'src/app/(minimal)/password-reset/page.tsx',
  'src/app/(minimal)/signup/page.tsx',
  'src/components/landing/hero.tsx',
  'src/components/admin/application-detail.tsx',
  'src/components/admin/status-badge.tsx',
  'src/components/booking/channel-selector.tsx',
  'src/components/mentors/mentor-card.tsx',
  'src/components/sessions/cancel-session-modal.tsx',
  'src/components/ui/toast.tsx',
]
const hardcoded = /\b(?:[a-z-]+:)*[a-z-]+-(?:green|red|yellow|amber|gray)-\d{2,3}(?:\/\d+)?\b/g
const brandPalette = /\b(?:[a-z-]+:)*[a-z-]+-(?:purple|fuchsia|violet|blue|indigo)-\d{2,3}(?:\/\d+)?\b/g

describe('status theme tokens', () => {
  for (const file of files) {
    test(`${file} has no green-*, red-*, yellow-*, amber-* or gray-* utility classes`, () => {
      const source = readFileSync(join(root, file), 'utf8')
      expect(source.match(hardcoded) ?? []).toEqual([])
    })
  }
})

describe('brand palette theme tokens', () => {
  for (const file of brandFiles) {
    test(`${file} has no purple-*, fuchsia-*, violet-*, blue-* or indigo-* utility classes`, () => {
      const source = readFileSync(join(root, file), 'utf8')
      expect(source.match(brandPalette) ?? []).toEqual([])
    })
  }
})
