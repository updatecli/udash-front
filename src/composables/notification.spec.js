import { describe, expect, it } from 'vitest'
import { describeRule, emptyRuleForm, formToRequest, ruleToForm } from '@/composables/notification'

describe('notification rules', () => {
  it('sends the filters under spec', () => {
    const form = {
      ...emptyRuleForm(),
      name: ' payments ',
      channels: ['mail'],
      recipients: ['team@example.com'],
      labels: ['team=payments'],
    }
    expect(formToRequest(form, true)).toEqual({
      name: 'payments',
      kind: 'pullrequest',
      channels: ['mail'],
      recipients: ['team@example.com'],
      spec: { labels: ['team=payments'] },
    })
  })

  it('leaves out what the kind or the channels do not take', () => {
    const form = { ...emptyRuleForm(), kind: 'digest', recipients: ['a@example.com'], results: ['✗'], timezone: 'UTC' }
    const request = formToRequest(form, false)
    expect(request.recipients).toEqual([])
    expect(request.spec).toEqual({ schedule: '0 9 * * 1', timezone: 'UTC' })
  })

  it('edits a rule without changing it', () => {
    const rule = {
      name: 'weekly', kind: 'digest', channels: ['mail'], recipients: ['a@example.com'],
      spec: { labels: ['a=b'], repositories: ['https://example.com/r'], schedule: '@daily', timezone: 'Europe/Brussels', sendEmpty: true },
    }
    expect(formToRequest(ruleToForm(rule), true)).toEqual(rule)
  })

  it('keeps UTC for a digest without timezone', () => {
    expect(ruleToForm({ name: 'd', kind: 'digest', channels: [], spec: { schedule: '@daily' } }).timezone).toBe('UTC')
  })

  it('sums up a rule', () => {
    expect(describeRule({ spec: {} })).toBe('Every pipeline')
    expect(describeRule({ spec: { schedule: '@daily', labels: ['a=b'] } })).toBe('@daily (UTC) · labels: a=b')
  })
})
