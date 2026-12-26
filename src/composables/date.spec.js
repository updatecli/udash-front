import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  sanitizeDateRange,
  formatAbsoluteDate,
  formatDay,
  describeOpenRange,
  getMaxDateStep,
  openWindow,
  formatToLayout,
  parseApiDate,
  stepToISO,
  toRelativeTime,
} from '@/composables/date'

// The test environment pins TZ to UTC, see vite.config.js.
const NOW = new Date('2026-09-22T12:00:00Z')

describe('parseApiDate', () => {
  it('reads the API timestamp format', () => {
    const date = parseApiDate('2026-09-21 09:16:41.459368 +0000 UTC')
    expect(date.toISOString()).toBe('2026-09-21T09:16:41.459Z')
  })

  it('applies the offset', () => {
    expect(parseApiDate('2026-09-21 09:16:41 +0200').toISOString()).toBe('2026-09-21T07:16:41.000Z')
  })

  it('reads ISO strings and passes dates through', () => {
    expect(parseApiDate('2026-09-21T09:16:41Z').toISOString()).toBe('2026-09-21T09:16:41.000Z')
    expect(parseApiDate(NOW)).toBe(NOW)
  })

  it('gives an invalid date for garbage', () => {
    expect(Number.isNaN(parseApiDate('yesterday').getTime())).toBe(true)
  })
})

describe('toRelativeTime', () => {
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

  it.each([
    ['2026-09-22T11:59:30Z', -30, 'second'],
    ['2026-09-22T11:57:00Z', -3, 'minute'],
    ['2026-09-22T07:00:00Z', -5, 'hour'],
    ['2026-09-20T12:00:00Z', -2, 'day'],
  ])('says %s is %i %s(s) away', (raw, value, unit) => {
    expect(toRelativeTime(raw, NOW.getTime())).toBe(rtf.format(value, unit))
  })

  it('falls back to the date once it is more than a month old', () => {
    const raw = '2026-06-01T12:00:00Z'
    expect(toRelativeTime(raw, NOW.getTime())).toBe(formatAbsoluteDate(raw))
  })

  it('returns an empty string for an unreadable date', () => {
    expect(toRelativeTime('nope', NOW.getTime())).toBe('')
    expect(formatAbsoluteDate('nope')).toBe('')
    expect(formatDay('nope')).toBe('')
  })

  it('shows a day without its time', () => {
    const raw = '2026-10-08T22:31:09Z'
    expect(formatDay(raw)).toBe(new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(raw)))
    expect(formatDay(raw)).not.toContain('22')
  })
})

describe('date range steps', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('formats a date in the API layout', () => {
    expect(formatToLayout(NOW)).toBe('2026-09-22 12:00:00+00:00')
  })

  it('counts the first 24 steps in hours and the rest in days', () => {
    expect(stepToISO(0)).toBe('2026-09-22 12:00:00+00:00')
    expect(stepToISO(5)).toBe('2026-09-22 07:00:00+00:00')
    expect(stepToISO(23)).toBe('2026-09-21 13:00:00+00:00')
    expect(stepToISO(24)).toBe('2026-09-21 12:00:00+00:00')
    expect(stepToISO(30)).toBe('2026-09-15 12:00:00+00:00')
  })
})

describe('sanitizeDateRange', () => {
  it('clamps, orders and keeps the ends apart', () => {
    expect(sanitizeDateRange([0, 400], 53)).toEqual([0, 53])
    expect(sanitizeDateRange([24, 0], 53)).toEqual([0, 24])
    expect(sanitizeDateRange([5, 5], 53)).toEqual([4, 5])
    expect(sanitizeDateRange([0, 0], 53)).toEqual([0, 1])
    expect(sanitizeDateRange([90, 90], 53)).toEqual([52, 53])
  })

  it('rejects what is not a range', () => {
    expect(sanitizeDateRange('x', 53)).toBeNull()
    expect(sanitizeDateRange([1, 'a'], 53)).toBeNull()
  })
})

describe('open ranges', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('leaves out the bounds an open range does not have', () => {
    const max = getMaxDateStep()
    expect(openWindow([0, max])).toEqual({ after: '', before: '' })
    expect(openWindow([0, 24])).toEqual({ after: '2026-09-21 12:00:00+00:00', before: '' })
    expect(openWindow([25, max])).toEqual({ after: '', before: '2026-09-20 12:00:00+00:00' })
  })

  it('describes them', () => {
    const max = getMaxDateStep()
    expect(describeOpenRange([0, max])).toBe('Any time')
    expect(describeOpenRange([25, max])).toBe('Until 2 days ago')
    expect(describeOpenRange([0, 30])).toBe('Last 7 days')
  })
})
