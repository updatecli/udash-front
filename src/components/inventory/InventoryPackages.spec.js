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

  it('reads every repository of a package on demand', async () => {
    const wrapper = await mountTable()

    const more = wrapper.get('.more-row button')
    expect(more.text()).toBe('Show all 7 repositories')
    await more.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.repository-row')).toHaveLength(7)
    expect(wrapper.find('.more-row').exists()).toBe(false)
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
