import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

const v = (id, version, extra = {}) => ({ id, version, purl: 'pkg:docker/library/nginx', skipped: false, ...extra })
const scm = (n) => ({ ID: `s${n}`, URL: `https://github.com/updatecli/repo${n}.git`, Branch: 'main' })
const row = (n, outdated) => ({
  purl: 'pkg:docker/library/nginx',
  scm: scm(n),
  outdated,
  in_use: [outdated ? v('old', '1.25.0') : v('new', '1.27.3')],
  available: [v('new', '1.27.3')],
  last_pipeline_report_at: '2026-12-22T10:00:00Z',
})

const group = {
  purl: 'pkg:docker/library/nginx',
  scm_count: 7,
  outdated_count: 2,
  last_pipeline_report_at: '2026-12-22T10:00:00Z',
  in_use: [v('new', '1.27.3', { repository_count: 5 }), v('old', '1.25.0', { repository_count: 2 })],
  available: [v('new', '1.27.3', { repository_count: 7 })],
  scm_packages: [1, 2, 3, 4, 5].map((n) => row(n, n > 3)),
}

const RouterLinkStub = { props: ['to'], template: '<a><slot /></a>' }

async function mountTable({ filter = {}, open = true } = {}) {
  api.apiFetch.mockImplementation(async (path, { body }) => {
    if (path === '/inventory/purls/search') {
      return { purls: [structuredClone(group)], total_count: 1 }
    }
    if (path === '/inventory/scms/search') {
      expect(body.purl).toBe(group.purl)
      return { scm_packages: [1, 2, 3, 4, 5, 6, 7].map((n) => row(n, n > 5)), total_count: 7 }
    }
    return {}
  })
  const { default: InventoryPackages } = await import('@/components/inventory/InventoryPackages.vue')
  const wrapper = mount(InventoryPackages, { props: { filter }, global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  if (open && !filter.purl) {
    await wrapper.get('.package-row .cell--toggle button').trigger('click')
  }
  return wrapper
}

afterEach(() => {
  api.apiFetch.mockReset()
})

describe('InventoryPackages', () => {
  it('heads each package with a summary of its repositories', async () => {
    const wrapper = await mountTable()

    const heading = wrapper.get('.package-row')
    expect(heading.text()).toContain('library/nginx')
    expect(heading.text()).toContain('7 repositories · 2 behind')
    expect(heading.text()).toMatch(/1\.27\.3\s*×5/)
    expect(heading.text()).toMatch(/1\.25\.0\s*×2/)
    expect(wrapper.findAll('.repository-row')).toHaveLength(5)
    expect(api.apiFetch.mock.calls[0][1].body.scm_limit).toBe(5)
  })

  it('shows no advisories column while no version carries a vulnerability status', async () => {
    const wrapper = await mountTable()
    expect(wrapper.find('.cell--advisories').exists()).toBe(false)
  })

  it('tells the vulnerability status of the versions in use of each package and repository', async () => {
    const status = (state, extra = {}) => ({ vulnerability: { state, ...extra } })
    api.apiFetch.mockImplementation(async (path) => {
      if (path === '/inventory/purls/search') {
        const g = structuredClone(group)
        g.in_use = [v('new', '1.27.3', status('clear')), v('old', '1.25.0', status('affected', { count: 3, severity: 'high' }))]
        g.available = [v('new', '1.27.3', status('clear'))]
        g.scm_packages = [
          { ...row(1, false), in_use: [v('new', '1.27.3', status('clear'))] },
          { ...row(4, true), in_use: [v('old', '1.25.0', status('affected', { count: 3, severity: 'high' }))] },
        ]
        return { purls: [g], total_count: 1 }
      }
      return { scm_packages: [], total_count: 0 }
    })
    const { default: InventoryPackages } = await import('@/components/inventory/InventoryPackages.vue')
    const wrapper = mount(InventoryPackages, { props: { filter: {} }, global: { stubs: { RouterLink: RouterLinkStub } } })
    await flushPromises()
    await wrapper.get('.package-row .cell--toggle button').trigger('click')

    expect(wrapper.get('thead').text()).toContain('Advisories')
    // The package reads its worst version in use, and links to the advisories of its versions in use.
    const pkg = wrapper.get('.package-row .cell--advisories a')
    expect(pkg.attributes('aria-label')).toBe('3 advisories affect it, the most severe high: show them')
    expect(pkg.classes()).toContain('vulnerability-status--severe')
    // A shield each, its state on hover and for screen readers.
    const repos = wrapper.findAll('.repository-row .cell--advisories .vulnerability-status').map((mark) => mark.attributes('aria-label'))
    expect(repos).toEqual([
      'No known advisory: the vulnerability database knows none affecting it',
      '3 advisories affect it, the most severe high: show them',
    ])
  })

  it('reads every repository of a package on demand', async () => {
    const wrapper = await mountTable()

    const more = wrapper.get('.more-row button')
    expect(more.text()).toBe('Show all 7 repositories')
    await more.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.repository-row')).toHaveLength(7)
    expect(wrapper.find('.more-row').exists()).toBe(false)
  })

  it('keeps every repository on screen when a refresh cannot read them again', async () => {
    const wrapper = await mountTable()
    await wrapper.get('.more-row button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.repository-row')).toHaveLength(7)

    const answer = api.apiFetch.getMockImplementation()
    api.apiFetch.mockImplementation(async (path, options) => {
      if (path === '/inventory/scms/search') throw Object.assign(new Error('offline'), { status: 503 })
      return answer(path, options)
    })
    const { refreshNow } = await import('@/composables/live')
    refreshNow()
    await flushPromises()

    expect(wrapper.findAll('.repository-row')).toHaveLength(7)
  })

  it('keeps an ignore made while the page was loading', async () => {
    const wrapper = await mountTable()
    let answer
    const answer0 = api.apiFetch.getMockImplementation()
    api.apiFetch.mockImplementation((path, options) => {
      if (path === '/inventory/purls/search') return new Promise((resolve) => { answer = () => resolve(answer0(path, options)) })
      return answer0(path, options)
    })
    const { refreshNow } = await import('@/composables/live')
    refreshNow()
    await flushPromises()

    wrapper.vm.$.setupState.replace({ ...v('old', '1.25.0'), skipped: true, skipped_reason: 'later' })
    answer()
    await flushPromises()

    const old = wrapper.vm.$.setupState.groups[0].in_use.find((version) => version.id === 'old')
    expect(old.skipped).toBe(true)
    const rows = wrapper.vm.$.setupState.groups[0].scm_packages.filter((r) => r.in_use[0].id === 'old')
    expect(rows.every((r) => r.in_use[0].skipped)).toBe(true)
  })

  it('starts with every package collapsed to its summary', async () => {
    const wrapper = await mountTable({ open: false })

    expect(wrapper.findAll('.repository-row')).toHaveLength(0)
    expect(wrapper.get('.package-row .cell--toggle button').attributes('aria-expanded')).toBe('false')
  })

  it('opens the package a filter asks for', async () => {
    const wrapper = await mountTable({ filter: { purl: group.purl } })

    expect(wrapper.findAll('.repository-row')).toHaveLength(5)
  })

  it('hides the repositories of a package again', async () => {
    const wrapper = await mountTable()

    await wrapper.get('.package-row .cell--toggle button').trigger('click')

    expect(wrapper.findAll('.repository-row')).toHaveLength(0)
  })
})
