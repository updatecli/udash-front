import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

const PURL = 'pkg:github/ovh/venom'

function pkg(id, version) {
  return { id, purl: PURL, version, skipped: false, last_pipeline_report_at: '2026-09-22T11:00:00Z' }
}

async function mountInventory(found) {
  const { default: SourceInventory } = await import('@/components/pipeline/_sourceInventory.vue')
  const wrapper = mount(SourceInventory, {
    props: { purl: PURL, pipelineId: 'venom', found },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
  await flushPromises()
  return wrapper
}

afterEach(() => {
  api.apiFetch.mockReset()
})

describe('SourceInventory', () => {
  it('asks for the versions this pipeline found available for the package', async () => {
    api.apiFetch.mockResolvedValue({ packages: [] })
    await mountInventory(['v1.2.0', 'v1.2.0'])

    expect(api.apiFetch).toHaveBeenCalledWith('/inventory/packages/search', {
      method: 'POST',
      body: { purl: PURL, role: 'available', limit: 10, pipeline_id: 'venom' },
    })
  })

  it('tells the vulnerability status of each version, and keeps it once a version is ignored', async () => {
    api.apiFetch.mockResolvedValue({
      packages: [
        { ...pkg('a', '1.2.0'), vulnerability: { state: 'affected', count: 1, severity: 'critical' } },
        { ...pkg('b', '1.1.0'), vulnerability: { state: 'pending' } },
      ],
      total_count: 2,
    })
    const wrapper = await mountInventory(['v1.2.0'])
    const rows = wrapper.findAll('.source-inventory__version')
    expect(rows[0].get('.vulnerability-status').attributes('aria-label')).toBe('1 advisory affects it, the most severe critical: show it')
    expect(rows[0].findComponent(RouterLinkStub).props('to')).toEqual({
      path: '/vulnerabilities',
      query: { filter: expect.any(String) },
    })
    expect(rows[1].get('.vulnerability-status').attributes('aria-label')).toBe('Not checked yet against the vulnerability database')
    // Leading nowhere, a neutral shield is a button that shows its meaning on tap too.
    expect(rows[1].get('.vulnerability-status').element.tagName).toBe('BUTTON')

    // The answer of a change carries no status: the one the search gave stays.
    wrapper.findComponent({ name: 'SkipControl' }).vm.$emit('updated', { ...pkg('a', '1.2.0'), skipped: true })
    await flushPromises()
    expect(wrapper.findAll('.source-inventory__version')[0].find('.vulnerability-status--severe').exists()).toBe(true)
  })

  it('lists the version this report found first, whatever its v prefix', async () => {
    api.apiFetch.mockResolvedValue({ packages: [pkg('b', '1.3.0'), pkg('a', '1.2.0')] })
    const wrapper = await mountInventory(['v1.2.0', 'v1.2.0'])

    const rows = wrapper.findAll('.source-inventory__version')
    expect(rows[0].text()).toContain('1.2.0')
    expect(rows[0].text()).toContain('found by this report')
    expect(wrapper.text()).not.toContain('is not in the inventory')
  })

  it('says so when the version this report found is not in the inventory', async () => {
    api.apiFetch.mockResolvedValue({ packages: [pkg('b', '1.3.0')] })
    const wrapper = await mountInventory(['v1.2.0', 'v1.2.0'])

    expect(wrapper.text()).toContain('The version this report found, v1.2.0, is not in the inventory.')
  })
})

describe('SourceInventory on an older report', () => {
  it('asks for the version this report found when the newest ones miss it', async () => {
    api.apiFetch.mockImplementation(async (path, { body }) => {
      if (body.version === 'v1.2.0') return { packages: [pkg('a', '1.2.0')] }
      return { packages: [pkg('b', '1.3.0')] }
    })
    const wrapper = await mountInventory(['v1.2.0', 'v1.2.0'])

    expect(api.apiFetch.mock.calls[1][1].body).toEqual({ purl: PURL, role: 'available', limit: 1, pipeline_id: 'venom', version: 'v1.2.0' })
    expect(wrapper.findAll('.source-inventory__version')[0].text()).toContain('found by this report')
    expect(wrapper.text()).not.toContain('is not in the inventory')
  })

  it('tries the transformed value when the API refuses the raw one', async () => {
    api.apiFetch.mockImplementation(async (path, { body }) => {
      if (body.version === 'latest') throw Object.assign(new Error('not a version'), { status: 400 })
      if (body.version === '2.0.0') return { packages: [pkg('c', '2.0.0')] }
      return { packages: [] }
    })
    const wrapper = await mountInventory(['latest', '2.0.0'])

    expect(wrapper.text()).toContain('2.0.0')
    expect(wrapper.text()).toContain('found by this report')
  })

  it('keeps the answer for the current package when an older one arrives last', async () => {
    const answers = {}
    api.apiFetch.mockImplementation((path, { body }) => new Promise((resolve) => { answers[body.purl] = resolve }))
    const { default: SourceInventory } = await import('@/components/pipeline/_sourceInventory.vue')
    const wrapper = mount(SourceInventory, {
      props: { purl: PURL, pipelineId: 'venom', found: [] },
      global: { stubs: { RouterLink: RouterLinkStub } },
    })

    await wrapper.setProps({ purl: 'pkg:github/ovh/other' })
    answers['pkg:github/ovh/other']({ packages: [pkg('new', '2.0.0')], total_count: 1 })
    await flushPromises()
    answers[PURL]({ packages: [pkg('old', '1.0.0')], total_count: 1 })
    await flushPromises()

    expect(wrapper.text()).toContain('2.0.0')
    expect(wrapper.text()).not.toContain('1.0.0')
  })

  it('ignores a version change emitted while a reload has emptied the list', async () => {
    api.apiFetch.mockResolvedValue({ packages: [pkg('a', '1.0.0')], total_count: 1 })
    const wrapper = await mountInventory([])

    api.apiFetch.mockImplementation(() => new Promise(() => {}))
    await wrapper.setProps({ purl: 'pkg:github/ovh/other' })

    expect(() => wrapper.vm.$.setupState.replace({ ...pkg('a', '1.0.0'), skipped: true })).not.toThrow()
  })
})
