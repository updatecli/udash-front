import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

const RouterLinkStub = { props: ['to'], template: '<a><slot /></a>' }

const v = (id, version) => ({ id, version, purl: 'pkg:docker/library/nginx', skipped: false, scm_count: 2 })

const row = {
  purl: 'pkg:docker/library/nginx',
  scm: { ID: 's1', URL: 'https://github.com/updatecli/udash.git', Branch: 'main' },
  outdated: true,
  in_use: [v('a', '1.25.0'), v('b', '1.27.3')],
  available: [v('b', '1.27.3')],
}

async function mountDetail(props = { row }) {
  const { default: InventorySCMDetail } = await import('@/components/inventory/InventorySCMDetail.vue')
  const wrapper = mount(InventorySCMDetail, { props, global: { stubs: { RouterLink: RouterLinkStub } } })
  await flushPromises()
  return wrapper
}

afterEach(() => {
  api.apiFetch.mockReset()
})

describe('InventorySCMDetail', () => {
  it('lists each version once, with every role it has here', async () => {
    api.apiFetch.mockResolvedValue({ usages: [] })
    const wrapper = await mountDetail()

    const versions = wrapper.findAll('.scm-detail__version')
    expect(versions).toHaveLength(2)
    expect(versions[1].text()).toContain('1.27.3')
    expect(versions[1].text()).toContain('In use')
    expect(versions[1].text()).toContain('Available')
  })

  it('reads the pipelines of this repository branch and pairs what each found', async () => {
    api.apiFetch.mockResolvedValue({
      usages: [
        { pipeline_id: 'p1', pipeline_name: 'Bump nginx', last_report_id: 'r1', role: 'in_use', version: '1.25.0', scm: row.scm },
        { pipeline_id: 'p1', pipeline_name: 'Bump nginx', last_report_id: 'r1', role: 'available', version: '1.27.3', scm: row.scm },
      ],
    })
    const wrapper = await mountDetail({ row, filter: { startTime: 's', endTime: 'e' } })

    expect(api.apiFetch).toHaveBeenCalledWith('/inventory/usages/search', {
      method: 'POST',
      body: { purl: row.purl, scmid: 's1', start_time: 's', end_time: 'e' },
    })
    const pipelines = wrapper.findAll('.scm-detail__pipeline-list li')
    expect(pipelines).toHaveLength(1)
    expect(pipelines[0].text()).toMatch(/Bump nginx.*1\.25\.0.*1\.27\.3/)
  })

  it('keeps only the pipelines without repository for a row without one', async () => {
    api.apiFetch.mockResolvedValue({
      usages: [
        { pipeline_id: 'p1', pipeline_name: 'In a repository', last_report_id: 'r1', role: 'available', version: '1.27.3', scm: row.scm },
        { pipeline_id: 'p2', pipeline_name: 'Without repository', last_report_id: 'r2', role: 'available', version: '1.27.3' },
      ],
    })
    const wrapper = await mountDetail({ row: { ...row, scm: undefined } })

    expect(api.apiFetch.mock.calls[0][1].body.scmid).toBeUndefined()
    expect(wrapper.text()).toContain('Without repository')
    expect(wrapper.text()).not.toContain('In a repository')
  })
})
