import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import InventoryVersions from '@/components/inventory/InventoryVersions.vue'

const v = (id, version, extra = {}) => ({ id, version, purl: 'pkg:docker/library/nginx', skipped: false, ...extra })

describe('InventoryVersions', () => {
  it('reads in use then available when a pipeline is behind', () => {
    const wrapper = mount(InventoryVersions, {
      props: { row: { outdated: true, in_use: [v('a', '1.25.0')], available: [v('b', '1.27.3')] } },
    })
    expect(wrapper.text()).toMatch(/1\.25\.0.*1\.27\.3/)
    expect(wrapper.find('[aria-label="update available:"]').exists()).toBe(true)
  })

  it('says up to date when every version in use is available', () => {
    const wrapper = mount(InventoryVersions, {
      props: { row: { outdated: false, in_use: [v('b', '1.27.3')], available: [v('b', '1.27.3')] } },
    })
    expect(wrapper.text()).toBe('1.27.3up to date')
  })

  it('tells when only an available version was found', () => {
    const wrapper = mount(InventoryVersions, {
      props: { row: { outdated: false, in_use: [], available: [v('b', '1.27.3')] } },
    })
    expect(wrapper.text()).toBe('none in use1.27.3')
    expect(wrapper.find('[aria-label="available:"]').exists()).toBe(true)
  })

  it('shortens what is not a version and says so', () => {
    const line = 'FROM nginx:1.27.3 AS base RUN echo ' + 'x'.repeat(40)
    const wrapper = mount(InventoryVersions, {
      props: { row: { outdated: false, in_use: [v('a', line.replaceAll(' ', '_'))], available: [] } },
    })
    expect(wrapper.text()).toContain('…')
    expect(wrapper.text()).toContain('unrecognised value')
    expect(wrapper.text()).not.toContain(line.replaceAll(' ', '_'))
  })

  it('marks an ignored version with who ignored it', () => {
    const wrapper = mount(InventoryVersions, {
      props: { row: { outdated: false, in_use: [v('a', '1.25.0', { skipped: true, skipped_by: 'Pat', skipped_reason: 'CVE' })], available: [] } },
    })
    expect(wrapper.find('[aria-label="Ignored by Pat: CVE"]').exists()).toBe(true)
  })
})
