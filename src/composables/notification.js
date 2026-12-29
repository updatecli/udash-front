// What the notifications page needs to turn a rule of the API into a form, and back.

// RULE_KINDS lists the kinds of rules the form knows.
export const RULE_KINDS = [
  { value: 'pullrequest', title: 'New pull requests' },
  { value: 'digest', title: 'Scheduled digest' },
]

export function ruleKindTitle(kind) {
  return RULE_KINDS.find((k) => k.value === kind)?.title || kind
}

export function emptyRuleForm() {
  return {
    name: '',
    kind: 'pullrequest',
    channels: [],
    recipients: [],
    labels: [],
    repositories: [],
    results: [],
    schedule: '0 9 * * 1',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    sendEmpty: false,
  }
}

// specValue reads a setting whatever its case: the API accepts any.
function specValue(spec, name) {
  const key = Object.keys(spec || {}).find((k) => k.toLowerCase() === name.toLowerCase())
  return key === undefined ? undefined : spec[key]
}

export function ruleToForm(rule) {
  const form = {
    ...emptyRuleForm(),
    name: rule.name,
    kind: rule.kind,
    channels: [...rule.channels],
    recipients: [...(rule.recipients || [])],
    // Without a timezone, the API reads the schedule in UTC.
    timezone: 'UTC',
  }
  for (const name of ['labels', 'repositories', 'results', 'schedule', 'timezone', 'sendEmpty']) {
    form[name] = specValue(rule.spec, name) ?? form[name]
  }
  return form
}

// formToRequest leaves out what does not apply to the kind or the channels selected, which
// the API would refuse.
export function formToRequest(form, takesRecipients) {
  const spec = {}
  const lists = form.kind === 'pullrequest' ? ['labels', 'repositories', 'results'] : ['labels', 'repositories']
  for (const name of lists) {
    if (form[name].length > 0) {
      spec[name] = form[name]
    }
  }
  if (form.kind === 'digest') {
    spec.schedule = form.schedule.trim()
    if (form.timezone) {
      spec.timezone = form.timezone
    }
    if (form.sendEmpty) {
      spec.sendEmpty = true
    }
  }
  return {
    name: form.name.trim(),
    kind: form.kind,
    channels: form.channels,
    recipients: takesRecipients ? form.recipients : [],
    spec,
  }
}

// describeRule sums up what a rule selects, for the list.
export function describeRule(rule) {
  const parts = []
  const schedule = specValue(rule.spec, 'schedule')
  if (schedule) {
    parts.push(`${schedule} (${specValue(rule.spec, 'timezone') || 'UTC'})`)
  }
  for (const name of ['labels', 'repositories', 'results']) {
    const values = specValue(rule.spec, name)
    if (values?.length) {
      parts.push(`${name}: ${values.join(', ')}`)
    }
  }
  return parts.join(' · ') || 'Every pipeline'
}
