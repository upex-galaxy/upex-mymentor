export const MAX_RATE_PARAM = 'maxRate'
export const MAX_RATE_LIMIT = 1_000_000

export type MaxRateParse =
  | { status: 'none' }
  | { status: 'valid', value: number }
  | { status: 'invalid' }

const AMOUNT_PATTERN = /^(?:\d+(?:\.\d+)?|\.\d+)$/

export function parseMaxHourlyRate(raw: string | string[] | null | undefined): MaxRateParse {
  const first = Array.isArray(raw) ? raw[0] : raw
  const text = (first ?? '').trim()
  if (text === '') return { status: 'none' }
  if (!AMOUNT_PATTERN.test(text)) return { status: 'invalid' }
  const value = Number(text)
  if (!Number.isFinite(value) || value > MAX_RATE_LIMIT) return { status: 'invalid' }
  return { status: 'valid', value }
}

export function resolveMaxHourlyRate(raw: string | string[] | null | undefined): number | undefined {
  const parsed = parseMaxHourlyRate(raw)
  return parsed.status === 'valid' ? parsed.value : undefined
}

export function serializeMaxHourlyRate(value: number | undefined): string {
  return value === undefined ? '' : String(value)
}
