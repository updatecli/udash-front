import { describe, expect, it, vi } from 'vitest'
import {
  decodeBase64UrlUtf8,
  decodeFilterState,
  encodeBase64UrlUtf8,
  encodeFilterState,
  filterRequestBody,
} from '@/composables/filter'

describe('base64url', () => {
  it('round-trips text outside of Latin-1', () => {
    const value = 'label: café — 日本語 🚀'
    expect(decodeBase64UrlUtf8(encodeBase64UrlUtf8(value))).toBe(value)
  })

  it('only uses characters that are safe in a URL', () => {
    // Bytes chosen to produce "+", "/" and padding in plain base64.
    const encoded = encodeBase64UrlUtf8('\u00fb\u00ff\u00bf?')
    expect(encoded).not.toMatch(/[+/=]/)
  })

  it('decodes every padding length', () => {
    for (const value of ['a', 'ab', 'abc', 'abcd']) {
      expect(decodeBase64UrlUtf8(encodeBase64UrlUtf8(value))).toBe(value)
    }
  })
})

describe('filter state', () => {
  it('round-trips a nested filter', () => {
    const state = { dateRange: [0, 30], labels: { team: 'infra' }, results: ['✗', '⚠'] }
    expect(decodeFilterState(encodeFilterState(state))).toEqual(state)
  })

  it('returns null for a missing or non-string blob', () => {
    expect(decodeFilterState('')).toBeNull()
    expect(decodeFilterState(undefined)).toBeNull()
    expect(decodeFilterState(42)).toBeNull()
  })

  it('returns null rather than throwing on a blob pasted by hand', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(decodeFilterState('not base64 at all!')).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('returns null when the blob decodes to something other than an object', () => {
    expect(decodeFilterState(encodeBase64UrlUtf8('"a string"'))).toBeNull()
    expect(decodeFilterState(encodeBase64UrlUtf8('null'))).toBeNull()
  })
})

describe('filterRequestBody', () => {
  it('reads the date range, the labels and the results', () => {
    expect(filterRequestBody({
      startTime: '2026-09-01T00:00:00Z',
      endTime: '2026-09-02T00:00:00Z',
      labels: { team: 'infra', tier: 1 },
      results: ['✗'],
      openAction: true,
    })).toEqual({
      start_time: '2026-09-01T00:00:00Z',
      end_time: '2026-09-02T00:00:00Z',
      labels: { team: 'infra', tier: '1' },
      results: ['✗'],
    })
  })

  it('leaves out what is unset', () => {
    expect(filterRequestBody(null)).toEqual({})
    expect(filterRequestBody({ startTime: '2026-09-01T00:00:00Z', labels: {}, results: [] })).toEqual({})
  })

  it('carries the package, and its version only with a purl', () => {
    expect(filterRequestBody({ purl: 'pkg:docker/library/nginx', version: '1.27.2' }))
      .toEqual({ purl: 'pkg:docker/library/nginx', version: '1.27.2' })
    expect(filterRequestBody({ purl: 'pkg:docker/library/nginx' })).toEqual({ purl: 'pkg:docker/library/nginx' })
    expect(filterRequestBody({ version: '1.27.2' })).toEqual({})
  })
})
