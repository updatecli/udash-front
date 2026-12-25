import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { encodeFilterState } from '@/composables/filter'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

const route = vi.hoisted(() => ({ query: {} }))
const router = vi.hoisted(() => ({ replace: vi.fn(() => Promise.resolve()) }))

vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => router,
}))

const scms = [
  { ID: 's1', URL: 'https://github.com/updatecli/udash.git', Branch: 'main' },
  { ID: 's2', URL: 'https://github.com/updatecli/udash.git', Branch: 'v1' },
  { ID: 's3', URL: 'https://gitlab.com/updatecli/udash.git', Branch: 'main' },
]

async function mountFilter({ scmList = scms, scmFails = false } = {}) {
  api.apiFetch.mockImplementation(async (path) => {
    if (path === '/inventory/types') {
      return { types: [{ type: 'docker', package_count: 3 }, { type: 'helm', package_count: 1 }] }
    }
    if (scmFails) {
      throw new Error('boom')
    }
    return { scms: scmList }
  })
  const { default: InventoryFilter } = await import('@/components/inventory/InventoryFilter.vue')
  const wrapper = mount(InventoryFilter)
  await flushPromises()
  return wrapper
}

function branchPicker(wrapper) {
  return wrapper.findAllComponents({ name: 'VAutocomplete' }).find((select) => select.props('label') === 'Branches')
}

function repositoryPicker(wrapper) {
  return wrapper.findAllComponents({ name: 'VAutocomplete' }).find((select) => select.props('label') === 'Git repositories')
}

function lastFilter(wrapper) {
  return wrapper.emitted('update-filter').at(-1)[0]
}

// Loading the component and Vuetify the first time takes seconds on a busy machine. Done
// here, under its own time limit, it no longer runs the first test past its own.
beforeAll(async () => {
  await import('@/components/inventory/InventoryFilter.vue')
}, 30000)

afterEach(() => {
  api.apiFetch.mockReset()
  router.replace.mockClear()
  route.query = {}
  localStorage.clear()
})

describe('InventoryFilter repositories', () => {
  it('opens the advanced filter on a linked repository and lists each repository once', async () => {
    route.query = { repository: 'https://github.com/updatecli/udash.git' }
    const wrapper = await mountFilter()

    const picker = repositoryPicker(wrapper)
    expect(picker.props('modelValue')).toEqual(['https://github.com/updatecli/udash.git'])
    expect(picker.props('items')).toEqual([
      { value: 'none', title: 'No Git repository', subtitle: 'Pipelines that target no repository' },
      { value: 'https://github.com/updatecli/udash.git', title: 'github.com/updatecli/udash', subtitle: 'main · v1' },
      { value: 'https://gitlab.com/updatecli/udash.git', title: 'gitlab.com/updatecli/udash', subtitle: 'main' },
    ])
    expect(lastFilter(wrapper).repositories).toEqual(['https://github.com/updatecli/udash.git'])
    expect(wrapper.text()).toContain('1 repository')
  })

  it('reads repository repeated in a link as several repositories', async () => {
    route.query = { repository: ['https://github.com/updatecli/udash.git', 'https://gitlab.com/updatecli/udash.git'] }
    const wrapper = await mountFilter()
    expect(lastFilter(wrapper).repositories).toEqual(['https://github.com/updatecli/udash.git', 'https://gitlab.com/updatecli/udash.git'])
    expect(wrapper.text()).toContain('2 repositories')
  })

  it('narrows to several repositories, and clears them', async () => {
    route.query = { repository: 'https://github.com/updatecli/udash.git' }
    const wrapper = await mountFilter()

    await repositoryPicker(wrapper).vm.$emit('update:modelValue', ['https://github.com/updatecli/udash.git', 'https://gitlab.com/updatecli/udash.git'])
    await wrapper.get('form').trigger('submit')
    expect(lastFilter(wrapper).repositories).toEqual(['https://github.com/updatecli/udash.git', 'https://gitlab.com/updatecli/udash.git'])
    const query = router.replace.mock.calls.at(-1)[0].query
    expect(query.repository).toBeUndefined()
    expect(query.filter).toBeTruthy()

    await repositoryPicker(wrapper).vm.$emit('update:modelValue', null)
    await wrapper.get('form').trigger('submit')
    expect(lastFilter(wrapper).repositories).toEqual([])
  })

  it('keeps a linked repository the list does not know, marked', async () => {
    route.query = { repository: 'https://gone.org/old.git' }
    const wrapper = await mountFilter()
    expect(repositoryPicker(wrapper).props('items')[1]).toEqual({
      value: 'https://gone.org/old.git', title: 'gone.org/old', subtitle: 'Not in the repository list',
    })
    expect(lastFilter(wrapper).repositories).toEqual(['https://gone.org/old.git'])
  })

  it('keeps a linked repository when the list fails to load', async () => {
    route.query = { repository: 'https://github.com/updatecli/udash.git' }
    const wrapper = await mountFilter({ scmFails: true })
    expect(repositoryPicker(wrapper).props('items')).toEqual([
      { value: 'none', title: 'No Git repository', subtitle: 'Pipelines that target no repository' },
      { value: 'https://github.com/updatecli/udash.git', title: 'github.com/updatecli/udash', subtitle: 'Not in the repository list' },
    ])
  })

  it('narrows a repository to the branches picked, and keeps the others whole', async () => {
    route.query = { repository: ['https://github.com/updatecli/udash.git', 'https://gitlab.com/updatecli/udash.git'] }
    const wrapper = await mountFilter()

    const branches = branchPicker(wrapper)
    expect(branches.props('disabled')).toBe(false)
    expect(branches.props('items').map((item) => item.value)).toEqual(['s1', 's2', 's3'])

    await branches.vm.$emit('update:modelValue', ['s2'])
    await wrapper.get('form').trigger('submit')
    expect(lastFilter(wrapper).repositories).toEqual(['https://gitlab.com/updatecli/udash.git'])
    expect(lastFilter(wrapper).scmids).toEqual(['s2'])
    expect(wrapper.text()).toContain('2 repositories · 1 branch')

    // Removing the repository drops its branches.
    await repositoryPicker(wrapper).vm.$emit('update:modelValue', ['https://gitlab.com/updatecli/udash.git'])
    await wrapper.get('form').trigger('submit')
    expect(lastFilter(wrapper).repositories).toEqual(['https://gitlab.com/updatecli/udash.git'])
    expect(lastFilter(wrapper).scmids).toEqual([])
    expect(branchPicker(wrapper).props('modelValue')).toEqual([])
  })

  it('waits for a repository before offering branches', async () => {
    route.query = { repository: 'https://github.com/updatecli/udash.git' }
    const wrapper = await mountFilter()
    await repositoryPicker(wrapper).vm.$emit('update:modelValue', [])
    expect(branchPicker(wrapper).props('disabled')).toBe(true)
  })

  it('restores picked branches before the repository list loads', async () => {
    route.query = { filter: encodeFilterState({
      repositories: ['https://github.com/updatecli/udash.git'], branches: [{ id: 's2', repository: 'https://github.com/updatecli/udash.git' }],
    }) }
    api.apiFetch.mockImplementation(async () => new Promise(() => {}))
    const { default: InventoryFilter } = await import('@/components/inventory/InventoryFilter.vue')
    const wrapper = mount(InventoryFilter)
    await flushPromises()
    expect(lastFilter(wrapper).repositories).toEqual([])
    expect(lastFilter(wrapper).scmids).toEqual(['s2'])
  })

  it('keeps the packages of pipelines without a Git repository next to a repository', async () => {
    route.query = { filter: encodeFilterState({ repositories: ['none', 'https://gitlab.com/updatecli/udash.git'] }) }
    const wrapper = await mountFilter()

    expect(lastFilter(wrapper).scmids).toEqual(['none'])
    expect(lastFilter(wrapper).repositories).toEqual(['https://gitlab.com/updatecli/udash.git'])
    expect(repositoryPicker(wrapper).props('items')[0].title).toBe('No Git repository')
  })

  it('restores the repositories of a shared filter', async () => {
    route.query = { filter: encodeFilterState({ repositories: ['https://gitlab.com/updatecli/udash.git'] }) }
    const wrapper = await mountFilter()
    expect(lastFilter(wrapper).repositories).toEqual(['https://gitlab.com/updatecli/udash.git'])
  })

  it('keeps an applied filter in the URL only', async () => {
    const wrapper = await mountFilter()
    router.replace.mockClear()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(router.replace).toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
  })
})

describe('InventoryFilter ecosystem', () => {
  it('lists the ecosystems with their package counts', async () => {
    const wrapper = await mountFilter()
    const picker = wrapper.findAllComponents({ name: 'VSelect' }).find((select) => select.props('label') === 'Ecosystem')

    expect(picker.props('items')).toEqual([
      { value: 'docker', title: 'docker', subtitle: '3 packages' },
      { value: 'helm', title: 'helm', subtitle: '1 package' },
    ])
  })

  it('narrows to one ecosystem and drops the package', async () => {
    route.query = { purl: 'pkg:docker/library/nginx' }
    const wrapper = await mountFilter()

    wrapper.vm.setType('Helm')
    await flushPromises()

    const filter = lastFilter(wrapper)
    expect(filter.types).toEqual(['helm'])
    expect(filter.purl).toBe('')
  })
})

describe('InventoryFilter package', () => {
  function packageField(wrapper) {
    return wrapper.findAllComponents({ name: 'VTextField' }).find((field) => field.props('label') === 'Package')
  }

  function versionField(wrapper) {
    return wrapper.findAllComponents({ name: 'VTextField' }).find((field) => field.props('label') === 'Version')
  }

  it('searches by part of a name, alongside the ecosystems', async () => {
    const wrapper = await mountFilter()

    await packageField(wrapper).vm.$emit('update:modelValue', ' nginx ')
    await wrapper.findAllComponents({ name: 'VSelect' }).find((select) => select.props('label') === 'Ecosystem')
      .vm.$emit('update:modelValue', ['docker'])
    await wrapper.get('form').trigger('submit')

    const filter = lastFilter(wrapper)
    expect(filter.name).toBe('nginx')
    expect(filter.purl).toBe('')
    expect(filter.types).toEqual(['docker'])
    expect(versionField(wrapper).props('disabled')).toBe(true)
  })

  it('takes a package URL as one package, and keeps the name empty', async () => {
    const wrapper = await mountFilter()

    await packageField(wrapper).vm.$emit('update:modelValue', 'pkg:docker/library/nginx')
    await versionField(wrapper).vm.$emit('update:modelValue', '1.27.3')
    await wrapper.get('form').trigger('submit')

    const filter = lastFilter(wrapper)
    expect(filter.purl).toBe('pkg:docker/library/nginx')
    expect(filter.name).toBe('')
    expect(filter.version).toBe('1.27.3')
  })

  it('keeps a name when narrowing to an ecosystem', async () => {
    const wrapper = await mountFilter()
    await packageField(wrapper).vm.$emit('update:modelValue', 'nginx')

    wrapper.vm.setType('docker')
    await flushPromises()

    expect(lastFilter(wrapper)).toMatchObject({ name: 'nginx', types: ['docker'] })
  })

  it('restores a name from a shared link', async () => {
    const { encodeFilterState } = await import('@/composables/filter')
    route.query = { filter: encodeFilterState({ name: 'cobra' }) }
    const wrapper = await mountFilter()

    expect(packageField(wrapper).props('modelValue')).toBe('cobra')
    expect(lastFilter(wrapper).name).toBe('cobra')
  })
})

describe('InventoryFilter invalid links', () => {
  it('searches nothing from a link holding a version the API would refuse, and says so', async () => {
    route.query = { purl: 'pkg:docker/library/nginx', version: 'latest' }
    const wrapper = await mountFilter()
    expect(wrapper.emitted('update-filter')).toBeUndefined()
    expect(wrapper.emitted('invalid')).toHaveLength(1)
    expect(wrapper.text()).toContain('at least one digit')
  })
})
