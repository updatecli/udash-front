import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

vi.mock('@/router', () => ({
  default: {
    currentRoute: { value: { query: {} } },
    push: vi.fn(() => Promise.resolve()),
    replace: vi.fn(() => Promise.resolve()),
  },
}))

const FAILING = 'https://github.com/acme/failing'
const QUIET = 'https://github.com/acme/quiet'

function branch(id, byType = {}) {
  const total = Object.values(byType).reduce((sum, count) => sum + count, 0)
  return { id, total_result: total, total_result_by_type: byType, total_action_urls: 0 }
}

// Two repositories: one with a failure and an empty branch next to it, one up to date.
function scms() {
  return {
    total_count: 3,
    data: {
      [FAILING]: { main: branch('scm-1', { '✗': 1 }), stale: branch('scm-2') },
      [QUIET]: { main: branch('scm-3', { '✔': 2 }) },
    },
  }
}

async function mountSummary(props = {}) {
  api.apiFetch.mockResolvedValue(scms())
  const { default: Summary } = await import('@/components/scm/_summary.vue')
  const wrapper = mount(Summary, {
    props,
    global: { stubs: { SCMDoughnut: true, ActivityChart: true, VLazy: { template: '<div><slot /></div>' } } },
  })
  await flushPromises()
  return wrapper
}

afterEach(() => {
  api.apiFetch.mockReset()
  localStorage.clear()
})

describe('SCMDashboard defaults', () => {
  it('expands the repositories needing attention and draws an activity strip per branch', async () => {
    const wrapper = await mountSummary()

    // The failing repository comes first, expanded; the up to date one stays collapsed.
    expect(wrapper.findAll('[aria-expanded]').map((t) => t.attributes('aria-expanded'))).toEqual(['true', 'false'])
    expect(wrapper.findAllComponents({ name: 'ActivityChart' }).length).toBeGreaterThan(0)
    expect(wrapper.text()).toContain('Hide empty branches')
  })
})

describe('SCMDashboard on the reports page', () => {
  const reportsProps = { showActivity: false, startCollapsed: true, hideEmptyBranches: true }

  it('draws no activity strip, even once a repository is expanded', async () => {
    const wrapper = await mountSummary(reportsProps)

    await wrapper.find('[aria-expanded]').trigger('click')

    expect(wrapper.findAllComponents({ name: 'ActivityChart' })).toHaveLength(0)
    expect(wrapper.text()).toContain('main')
  })

  it('starts every repository collapsed, the failing one included', async () => {
    const wrapper = await mountSummary(reportsProps)

    const toggles = wrapper.findAll('[aria-expanded]')
    expect(toggles).toHaveLength(2)
    toggles.forEach((toggle) => expect(toggle.attributes('aria-expanded')).toBe('false'))
  })

  it('keeps the expanded repositories in the page only', async () => {
    const wrapper = await mountSummary(reportsProps)

    await wrapper.find('[aria-expanded]').trigger('click')

    expect(wrapper.find('[aria-expanded]').attributes('aria-expanded')).toBe('true')
    expect(localStorage.length).toBe(0)
  })

  it('always hides empty branches and offers no button to show them', async () => {
    const wrapper = await mountSummary(reportsProps)

    await wrapper.find('[aria-expanded]').trigger('click')

    expect(wrapper.text()).not.toContain('empty branches')
    expect(wrapper.text()).not.toContain('stale')
  })

  it('shows the empty state when the filter leaves every loaded branch empty', async () => {
    api.apiFetch.mockResolvedValue({ total_count: 1, data: { [QUIET]: { main: branch('scm-3') } } })
    const { default: Summary } = await import('@/components/scm/_summary.vue')
    const wrapper = mount(Summary, {
      props: reportsProps,
      global: { stubs: { SCMDoughnut: true, ActivityChart: true } },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('No pipeline reports match this filter')
  })

  it('asks the scm search for the repositories only, and says the pipelines without one have no card', async () => {
    const wrapper = await mountSummary({ ...reportsProps, filter: { scmids: ['none'], repositories: [FAILING] } })

    const { body } = api.apiFetch.mock.calls[0][1]
    expect(body.scmids).toBeUndefined()
    expect(body.repositories).toEqual([FAILING])
    expect(wrapper.text()).toContain('Pipelines without a Git repository have no summary here')
  })

  it('sends no scm search when only the pipelines without a repository are kept', async () => {
    const wrapper = await mountSummary({ ...reportsProps, filter: { scmids: ['none'] } })

    expect(api.apiFetch).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Pipelines without a Git repository have no summary here')
    // Their reports are on the reports page, under the same filter.
    expect(wrapper.text()).toContain('See their reports')
    expect(wrapper.text()).not.toContain('No pipeline reports match this filter')
    expect(wrapper.emitted('loaded').at(-1)).toEqual([true])
  })
})
