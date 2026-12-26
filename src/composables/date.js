import { getMaxHistoryDays } from '@/composables/runtime'

// parseApiDate reads the API's timestamps ("2026-09-21 09:16:41.459368 +0000 UTC") as well
// as ISO strings. Safari rejects the API form outright, so it is rewritten to ISO first.
export function parseApiDate(raw) {
    if (raw instanceof Date) {
        return raw
    }

    const match = String(raw || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?\s*([+-]\d{2}):?(\d{2})/)
    if (match) {
        const fraction = match[3] ? match[3].slice(0, 4) : ''
        return new Date(`${match[1]}T${match[2]}${fraction}${match[4]}:${match[5]}`)
    }

    return new Date(raw)
}

// toRelativeTime says how long ago something happened ("3 minutes ago", "2 days ago"),
// falling back to the date once it is more than a month old.
export function toRelativeTime(raw, now = Date.now()) {
    const date = parseApiDate(raw)
    if (Number.isNaN(date.getTime())) {
        return ''
    }

    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
    const seconds = Math.round((date.getTime() - now) / 1000)
    const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day']]

    let value = seconds
    for (const [size, unit] of steps) {
        if (Math.abs(value) < size) {
            return rtf.format(value, unit)
        }
        value = Math.round(value / size)
    }

    return formatAbsoluteDate(date)
}

// formatDay shows the day of a date without its time, for dates such as a publication
// where the time of day says nothing.
export function formatDay(raw) {
    const date = parseApiDate(raw)
    if (Number.isNaN(date.getTime())) {
        return ''
    }

    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

export function formatAbsoluteDate(raw) {
    const date = parseApiDate(raw)
    if (Number.isNaN(date.getTime())) {
        return ''
    }

    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(date)
}

export function toLocalDate(rawDate) {

    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" })

    const formatter = new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium'
    })

    const date = parseApiDate(rawDate)
    const now = new Date()
    const diffSec = Math.floor((now - date) / 1000)

    if (diffSec < 60) {
        return rtf.format(-diffSec, 'second')
    }

    const distMin = Math.floor(diffSec / 60)
    if (distMin < 60) {
        return rtf.format(-distMin, 'minute')
    }

    return formatter.format(date)
}


function stepToDate(step) {
      const now = new Date(Date.now())
      const date = new Date(now)

      if (step < 24) {
        date.setHours(date.getHours() - step)
      } else {
        const daysAgo = step - 23
        date.setDate(date.getDate() - daysAgo)
      }

      return date
}

export function stepToISO(step) {
      return formatToLayout(stepToDate(step))
}

export function formatToLayout(date) {
      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      const hours = String(date.getHours()).padStart(2, '0')
      const minutes = String(date.getMinutes()).padStart(2, '0')
      const seconds = String(date.getSeconds()).padStart(2, '0')

      const offset = -date.getTimezoneOffset()
      const offsetHours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')
      const offsetMinutes = String(Math.abs(offset) % 60).padStart(2, '0')
      const sign = offset >= 0 ? '+' : '-'
      const tzOffset = `${sign}${offsetHours}:${offsetMinutes}`

      return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}${tzOffset}`
}

// The date filters pick a range in "steps ago". Steps 0-23 are hours, and from 24
// onwards a step is a day, so the step for D days back is D + DAY_STEP_OFFSET. A range
// is [newest, oldest]: dateRange[0] is the step closest to now.
export const DAY_STEP_OFFSET = 23

// DEFAULT_DATE_RANGE is the last day.
export const DEFAULT_DATE_RANGE = [0, 24]

// getMaxDateStep is how far back a date filter reaches: the instance's configured
// history window.
export function getMaxDateStep() {
    return getMaxHistoryDays() + DAY_STEP_OFFSET
}

// daysToStep returns the step reaching back the given number of days.
export function daysToStep(days) {
    return days + DAY_STEP_OFFSET
}

export function describeRelativeStep(step) {
    if (step === 0) {
        return 'Now'
    }

    if (step < 24) {
        return step === 1 ? '1 hour ago' : `${step} hours ago`
    }

    const daysAgo = step - DAY_STEP_OFFSET
    return daysAgo === 1 ? '1 day ago' : `${daysAgo} days ago`
}

// describeDateRange summarises a range for a collapsed filter: "Last 7 days", or
// "14 days ago to 2 days ago" when it does not reach now.
export function describeDateRange([newest, oldest]) {
    if (newest === 0) {
        return `Last ${describeRelativeStep(oldest).replace(/ ago$/, '').replace(/^1 /, '')}`
    }

    return `${describeRelativeStep(oldest)} to ${describeRelativeStep(newest).toLowerCase()}`
}

// dateRangeWindow turns a range into the timestamps the API expects. It reads the clock
// on every call, so a page left open asks for the window as it stands now.
export function dateRangeWindow([newest, oldest]) {
    return {
        start: stepToISO(oldest),
        end: stepToISO(newest),
    }
}

// openWindow turns a range whose oldest end may mean "any time", as the date slider
// draws it with unboundedOldest, into optional bounds: after is empty at the far end,
// before is empty when the range reaches now. It reads the clock on every call.
export function openWindow([newest, oldest], maxStep = getMaxDateStep()) {
    return {
        after: oldest >= maxStep ? '' : stepToISO(oldest),
        before: newest <= 0 ? '' : stepToISO(newest),
    }
}

// describeOpenRange summarises such a range: "Any time", "Until 2 days ago", or what
// describeDateRange says of a bounded one.
export function describeOpenRange([newest, oldest], maxStep = getMaxDateStep()) {
    if (oldest < maxStep) {
        return describeDateRange([newest, oldest])
    }
    if (newest <= 0) {
        return 'Any time'
    }
    return `Until ${describeRelativeStep(newest).toLowerCase()}`
}

// sanitizeDateRange returns a restored range kept inside [0, maxStep], ordered as
// [newest, oldest] with its ends apart, or null when the value is not a range. A range saved while the instance allowed more history would
// otherwise survive a lowered MAX_HISTORY_DAYS and keep querying beyond it.
export function sanitizeDateRange(value, maxStep) {
    if (!Array.isArray(value) || value.length !== 2) {
        return null
    }

    const steps = value.map(Number)
    if (!steps.every(Number.isFinite)) {
        return null
    }

    let [newest, oldest] = steps
        .map((step) => Math.min(Math.max(Math.round(step), 0), maxStep))
        .sort((a, b) => a - b)

    // An empty range would match nothing: keep the ends apart, as the slider does.
    if (newest === oldest) {
        if (newest === 0) {
            oldest = Math.min(1, maxStep)
        } else {
            newest -= 1
        }
    }

    return [newest, oldest]
}
