import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { decodeFilterState } from '@/composables/filter'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

function answer(result) {
  api.apiFetch.mockImplementation(async () => {
    if (result instanceof Error) {
      throw result
    }
    return result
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

    expect(api.apiFetch.mock.calls.map(([path]) => path)).toEqual(['/inventory/purls/search'])
    const { body } = api.apiFetch.mock.calls[0][1]
    expect(body).toMatchObject({ outdated: true, limit: 1, page: 1 })
    expect(body.start_time).toBeTruthy()

    expect(wrapper.get('h2').text()).toBe('Package updates')
    expect(wrapper.text()).toContain('12 packages have an update available')
    const link = wrapper.findComponent({ name: 'VBtn' }).props('to')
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
})
