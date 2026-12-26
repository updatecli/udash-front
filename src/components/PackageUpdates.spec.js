import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { decodeFilterState } from '@/composables/filter'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

// answer replies to the inventory search with result, and to the vulnerability searches
// with the advisories given, keyed by severity.
function answer(result, advisories = {}) {
  api.apiFetch.mockImplementation(async (path, { body }) => {
    if (result instanceof Error) {
      throw result
    }
    if (path !== '/vulnerabilities/search') {
      return result
    }
    const levels = ['critical', 'high', 'medium', 'low', 'unknown']
    const wanted = body.severities?.[0]
    const top = levels.find((level) => advisories[level])
    const severity = wanted ?? top
    return {
      vulnerabilities: severity && advisories[severity] ? [{ id: 'CVE-1', severity }] : [],
      total_count: wanted ? advisories[wanted] || 0 : levels.reduce((sum, level) => sum + (advisories[level] || 0), 0),
    }
  })
}

async function mountUpdates() {
  vi.resetModules()
  const { default: PackageUpdates } = await import('@/components/PackageUpdates.vue')
  const wrapper = mount(PackageUpdates, { global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-09-22T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
  api.apiFetch.mockReset()
})

describe('PackageUpdates', () => {
  it('counts the packages with an update available under its own heading, linking to the inventory', async () => {
    answer({ purls: [], total_count: 12 })
    const wrapper = await mountUpdates()

    expect(api.apiFetch.mock.calls[0][0]).toBe('/inventory/purls/search')
    const { body } = api.apiFetch.mock.calls[0][1]
    expect(body).toMatchObject({ outdated: true, limit: 1, page: 1 })
    expect(body.start_time).toBeTruthy()

    expect(wrapper.get('h2').text()).toBe('Package updates')
    expect(wrapper.text()).toContain('12 packages have an update available')
    const link = wrapper.findAllComponents({ name: 'VBtn' })[0].props('to')
    expect(link.path).toBe('/inventory')
    expect(decodeFilterState(link.query.filter)).toMatchObject({ outdated: 'outdated' })
  })

  it('reads one package in the singular', async () => {
    answer({ purls: [], total_count: 1 })
    expect((await mountUpdates()).text()).toContain('1 package has an update available')
  })

  it('draws nothing, heading included, when nothing is behind or the inventory fails', async () => {
    answer({ purls: [], total_count: 0 })
    expect((await mountUpdates()).find('section').exists()).toBe(false)

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    answer(new Error('404'))
    expect((await mountUpdates()).find('section').exists()).toBe(false)
    warn.mockRestore()
  })

  it('keeps the last count when a refresh fails', async () => {
    answer({ purls: [], total_count: 12 })
    const wrapper = await mountUpdates()

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    answer(new Error('offline'))
    await vi.advanceTimersByTimeAsync(60 * 1000)
    await flushPromises()
    warn.mockRestore()

    expect(wrapper.text()).toContain('12 packages have an update available')
  })

  it('counts the advisories of the most severe grade affecting versions in use, linking to them', async () => {
    answer({ purls: [], total_count: 12 }, { high: 4, medium: 3, unknown: 23 })
    const wrapper = await mountUpdates()

    const searches = api.apiFetch.mock.calls.filter(([path]) => path === '/vulnerabilities/search').map(([, { body }]) => body)
    expect(searches).toEqual([
      { role: 'in_use', limit: 1, page: 1 },
      { role: 'in_use', severities: ['high'], limit: 1, page: 1 },
    ])
    const rows = wrapper.findAll('.package-updates__row')
    expect(rows).toHaveLength(2)
    expect(rows[1].text()).toContain('4 high-severity advisories affect packages in use')
    expect(rows[1].find('.text-error').exists()).toBe(true)
    const link = rows[1].findComponent({ name: 'VBtn' }).props('to')
    expect(link.path).toBe('/vulnerabilities')
    expect(decodeFilterState(link.query.filter)).toMatchObject({ severities: ['high'] })
  })

  it('tells unrated advisories apart, in a neutral tone', async () => {
    answer({ purls: [], total_count: 0 }, { unknown: 1 })
    const wrapper = await mountUpdates()

    expect(wrapper.find('section').exists()).toBe(true)
    expect(wrapper.text()).toContain('1 advisory of unknown severity affects packages in use')
    expect(wrapper.find('.text-medium-emphasis').exists()).toBe(true)
  })

  it('leaves the advisory row out when none affects a version in use', async () => {
    answer({ purls: [], total_count: 12 })
    const wrapper = await mountUpdates()

    expect(wrapper.findAll('.package-updates__row')).toHaveLength(1)
    expect(wrapper.text()).not.toContain('advisor')
  })
})
