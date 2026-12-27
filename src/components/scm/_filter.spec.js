import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { decodeFilterState, encodeFilterState } from '@/composables/filter'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

vi.mock('@/router', () => ({
  default: {
    currentRoute: { value: { query: {} } },
    replace: vi.fn(() => Promise.resolve()),
  },
}))

// labels answers the label endpoint: the key list, or the values of the asked key.
function labels(keys, valuesByKey = {}) {
  return async (query) => {
    const key = new URLSearchParams(query.split('?')[1]).get('key')
    if (key) {
      return { labels: (valuesByKey[key] || []).map((value) => ({ key, value })) }
    }
    return { labels: keys }
  }
}

// shared is the query of a link carrying the given filter state.
function shared(state) {
  return { filter: encodeFilterState(state) }
}

// urlFilter is the filter state the last apply wrote to the URL.
function urlFilter(router) {
  return decodeFilterState(router.replace.mock.calls.at(-1)[0].query.filter)
}

function keyCalls() {
  return api.apiFetch.mock.calls.map(([query]) => query).filter((query) => query.includes('keyonly=true'))
}

// The live module keeps its timers and tick at module level, so each mount gets fresh
// copies and refreshNow comes from the same copy the component subscribed to.
async function mountFilter({ showRepositoryBranch = false, query = {} } = {}) {
  vi.resetModules()
  const { default: router } = await import('@/router')
  router.currentRoute.value.query = query
  const { default: Filter } = await import('@/components/scm/_filter.vue')
  const { refreshNow } = await import('@/composables/live')
  const wrapper = mount(Filter, { props: { showRepositoryBranch } })
  await flushPromises()
  return { wrapper, refreshNow, router }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-09-22T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
  api.apiFetch.mockReset()
  localStorage.clear()
})

describe('PipelineSCMS label lists', () => {
  it('asks for the window as it stands when the live refresh fires', async () => {
    api.apiFetch.mockImplementation(labels(['team']))
    const { refreshNow } = await mountFilter()
    expect(keyCalls().at(-1)).toContain(encodeURIComponent('2026-09-22 12:00:00+00:00'))

    vi.setSystemTime(new Date('2026-09-22T13:00:00Z'))
    api.apiFetch.mockImplementation(labels(['team', 'squad']))
    refreshNow()
    await flushPromises()

    expect(keyCalls().at(-1)).toContain(encodeURIComponent('2026-09-22 13:00:00+00:00'))
  })

  it('offers keys first reported after the page loaded', async () => {
    api.apiFetch.mockImplementation(labels(['team']))
    const { wrapper, refreshNow } = await mountFilter()
    expect(wrapper.vm.labelKeys).toEqual(['team'])

    api.apiFetch.mockImplementation(labels(['team', 'squad']))
    refreshNow()
    await flushPromises()

    expect(wrapper.vm.labelKeys).toEqual(['team', 'squad'])
  })

  it('loads the values of a label restored from a shared filter', async () => {
    const query = shared({ dateRange: [0, 24], selectedLabels: [{ key: 'team', value: 'core' }] })
    api.apiFetch.mockImplementation(labels(['team'], { team: ['core', 'web'] }))

    const { wrapper } = await mountFilter({ query })

    expect(wrapper.vm.getLabelValuesForIndex(0)).toEqual(['core', 'web'])
  })

  it('keeps the lists it has when a refresh fails', async () => {
    const query = shared({ dateRange: [0, 24], selectedLabels: [{ key: 'team', value: 'core' }] })
    api.apiFetch.mockImplementation(labels(['team'], { team: ['core'] }))
    const { wrapper, refreshNow } = await mountFilter({ query })

    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    api.apiFetch.mockRejectedValue(new Error('offline'))
    refreshNow()
    await flushPromises()
    error.mockRestore()

    expect(wrapper.vm.labelKeys).toEqual(['team'])
    expect(wrapper.vm.getLabelValuesForIndex(0)).toEqual(['core'])
  })

  it('does not keep the lists of the previous range when a refresh fails', async () => {
    const query = shared({ dateRange: [0, 24], selectedLabels: [{ key: 'team', value: 'core' }] })
    api.apiFetch.mockImplementation(labels(['team'], { team: ['core'] }))
    const { wrapper } = await mountFilter({ query })

    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    api.apiFetch.mockRejectedValue(new Error('offline'))
    wrapper.vm.dateRange = [0, 2]
    await wrapper.vm.refreshLabels()
    await flushPromises()
    error.mockRestore()

    expect(wrapper.vm.labelKeys).toEqual([])
    expect(wrapper.vm.getLabelValuesForIndex(0)).toEqual([])
    wrapper.unmount()
  })

  it('drops a response that a newer refresh has superseded', async () => {
    api.apiFetch.mockImplementation(labels(['team']))
    const { wrapper } = await mountFilter()

    let answerOld
    api.apiFetch.mockImplementationOnce(() => new Promise((resolve) => { answerOld = resolve }))
    const older = wrapper.vm.refreshLabels()
    api.apiFetch.mockImplementation(labels(['squad']))
    await wrapper.vm.refreshLabels()

    answerOld({ labels: ['stale'] })
    await older

    expect(wrapper.vm.labelKeys).toEqual(['squad'])
  })
})

const GH = 'https://github.com/updatecli/udash.git'
const GL = 'https://gitlab.com/updatecli/udash.git'
const scms = [
  { ID: 's1', URL: GH, Branch: 'main' },
  { ID: 's2', URL: GH, Branch: 'v1' },
  { ID: 's3', URL: GL, Branch: 'main' },
]

// reportsApi answers the scm list next to the labels.
function reportsApi({ scmFails = false } = {}) {
  const answerLabels = labels([])
  return async (query) => {
    if (query.startsWith('/pipeline/scms')) {
      if (scmFails) {
        throw new Error('offline')
      }
      return { scms }
    }
    return answerLabels(query)
  }
}

function lastFilter(wrapper) {
  return wrapper.emitted('update-filter').at(-1)[0]
}

describe('PipelineSCMS repositories', () => {
  it('shows every repository until some are picked, without waiting for the list', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const { wrapper } = await mountFilter({ showRepositoryBranch: true })

    expect(lastFilter(wrapper).repositories).toBeUndefined()
    expect(lastFilter(wrapper).scmid).toBeUndefined()
    const picker = wrapper.findComponent({ name: 'VAutocomplete' })
    expect(picker.props('items').map((item) => item.title)).toEqual(['No Git repository', 'github.com/updatecli/udash', 'gitlab.com/updatecli/udash'])
  })

  it('narrows to several repositories and keeps them in the URL only', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const { wrapper, router } = await mountFilter({ showRepositoryBranch: true })

    await wrapper.findComponent({ name: 'VAutocomplete' }).vm.$emit('update:modelValue', [GH, GL])
    wrapper.vm.applyFilter()

    expect(lastFilter(wrapper).repositories).toEqual([GH, GL])
    expect(urlFilter(router).repositories).toEqual([GH, GL])
    expect(localStorage.length).toBe(0)
  })

  it('keeps the branch of an older link, resolved by the repository list', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    // github.com/updatecli/udash has two branches, main and v1: only main is kept.
    const query = shared({ dateRange: [0, 24], repository: GH, branch: 'main' })
    const { wrapper, router } = await mountFilter({ showRepositoryBranch: true, query })
    expect(lastFilter(wrapper).scmids).toEqual(['s1'])
    expect(lastFilter(wrapper).repositories).toBeUndefined()
    expect(urlFilter(router).branches).toEqual([{ id: 's1', repository: GH }])
  })

  it('searches nothing for an older link whose branch the list does not know, and says so', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const query = shared({ dateRange: [0, 24], repository: GH, branch: 'gone' })
    const { wrapper } = await mountFilter({ showRepositoryBranch: true, query })
    expect(wrapper.emitted('update-filter')).toBeUndefined()
    expect(wrapper.emitted('loaded').at(-1)).toEqual([false])
    expect(wrapper.text()).toContain('narrows to the branch gone of github.com/updatecli/udash')
  })

  it('lets an scmid in the link pick the selection over an older link\'s branch', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const query = { ...shared({ dateRange: [0, 24], repository: GH, branch: 'gone' }), scmid: 'none' }
    const { wrapper } = await mountFilter({ showRepositoryBranch: true, query })
    expect(wrapper.text()).not.toContain('narrows to the branch gone')
    expect(lastFilter(wrapper).scmids).toEqual(['none'])
  })

  it('resolves an older link\'s branch once the repository list loads on a retry', async () => {
    api.apiFetch.mockImplementation(reportsApi({ scmFails: true }))
    const query = shared({ dateRange: [0, 24], repository: GH, branch: 'main' })
    const { wrapper } = await mountFilter({ showRepositoryBranch: true, query })
    expect(wrapper.emitted('update-filter')).toBeUndefined()

    api.apiFetch.mockImplementation(reportsApi())
    await wrapper.vm.getSCMSData()
    expect(lastFilter(wrapper).scmids).toEqual(['s1'])
    expect(wrapper.text()).not.toContain('narrows to the branch')
  })

  it('reads a link to the pipelines without a repository as the "No Git repository" pick', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const query = { ...shared({ dateRange: [0, 24] }), scmid: 'none' }
    const { wrapper } = await mountFilter({ showRepositoryBranch: true, query })
    expect(lastFilter(wrapper).scmid).toBeUndefined()
    expect(lastFilter(wrapper).scmids).toEqual(['none'])
  })

  it('narrows to the branch of a link, in place of the picker, until it is removed', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const query = { ...shared({ dateRange: [0, 24], repositories: [GL] }), scmid: 's2' }
    const { wrapper, router } = await mountFilter({ showRepositoryBranch: true, query })

    expect(lastFilter(wrapper).scmid).toBe('s2')
    expect(lastFilter(wrapper).repositories).toBeUndefined()
    expect(wrapper.text()).toContain('github.com/updatecli/udash · v1')
    expect(wrapper.findComponent({ name: 'VAutocomplete' }).exists()).toBe(false)

    await wrapper.findAllComponents({ name: 'VChip' }).find((chip) => chip.props('closable')).vm.$emit('click:close')
    await flushPromises()

    expect(lastFilter(wrapper).scmid).toBeUndefined()
    expect(lastFilter(wrapper).repositories).toEqual([GL])
    expect(router.replace.mock.calls.at(-1)[0].query.scmid).toBeUndefined()
    expect(wrapper.findComponent({ name: 'VAutocomplete' }).exists()).toBe(true)
  })

  it('keeps a shared repository marked when the list fails to load', async () => {
    api.apiFetch.mockImplementation(reportsApi({ scmFails: true }))
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const query = shared({ dateRange: [0, 24], repositories: [GH] })
    const { wrapper } = await mountFilter({ showRepositoryBranch: true, query })
    error.mockRestore()

    expect(lastFilter(wrapper).repositories).toEqual([GH])
    expect(wrapper.findComponent({ name: 'VAutocomplete' }).props('items')[1].subtitle).toBe('Not in the repository list')
  })

  it('narrows a repository to its picked branches and keeps them with their repository', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const query = shared({ dateRange: [0, 24], repositories: [GH, GL] })
    const { wrapper, router } = await mountFilter({ showRepositoryBranch: true, query })

    const branches = wrapper.findAllComponents({ name: 'VAutocomplete' }).find((picker) => picker.props('label') === 'Branches')
    await branches.vm.$emit('update:modelValue', ['s2'])
    wrapper.vm.applyFilter()

    expect(lastFilter(wrapper).repositories).toEqual([GL])
    expect(lastFilter(wrapper).scmids).toEqual(['s2'])
    expect(urlFilter(router).branches).toEqual([{ id: 's2', repository: GH }])
  })

  it('starts from the default on a view reached without a filter in its URL', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const first = await mountFilter({ showRepositoryBranch: true })
    await first.wrapper.findComponent({ name: 'VAutocomplete' }).vm.$emit('update:modelValue', [GH])
    first.wrapper.vm.applyFilter()

    const { wrapper } = await mountFilter({ showRepositoryBranch: true })

    expect(lastFilter(wrapper).repositories).toBeUndefined()
  })

  it('leaves repositories out of the dashboard, which has no picker', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const query = shared({ dateRange: [0, 24], repositories: [GH], branches: [{ id: 's2', repository: GH }] })
    const { wrapper, router } = await mountFilter({ query })

    expect(lastFilter(wrapper).repositories).toBeUndefined()
    expect(urlFilter(router).repositories).toBeUndefined()
  })

  it('sends "No Git repository" as the scm id none, next to a repository', async () => {
    api.apiFetch.mockImplementation(reportsApi())
    const { wrapper, router } = await mountFilter({ showRepositoryBranch: true })

    await wrapper.findComponent({ name: 'VAutocomplete' }).vm.$emit('update:modelValue', ['none', GH])
    wrapper.vm.applyFilter()

    expect(lastFilter(wrapper).scmids).toEqual(['none'])
    expect(lastFilter(wrapper).repositories).toEqual([GH])
    expect(urlFilter(router).repositories).toEqual(['none', GH])
  })
})
