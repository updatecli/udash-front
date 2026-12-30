import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { VApp } from 'vuetify/components'
import HeadNavigation from '@/components/HeadNavigation.vue'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', () => ({ apiFetch: api.apiFetch }))
vi.mock('@/composables/runtime', async (importOriginal) => ({ ...(await importOriginal()), isAuthEnabled: true }))
vi.mock('@/composables/auth', () => ({
  useAuth: () => ({ isAuthenticated: ref(true), isLoading: ref(false), user: ref(null) }),
}))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRoute: () => ({ fullPath: '/' }) }))

let wrapper

async function openMenu() {
  const Host = defineComponent({ render: () => h(VApp, () => h(HeadNavigation)) })
  wrapper = mount(Host, { global: { stubs: { LiveStatus: true, ThemeSwitcher: true } } })
  await wrapper.get('[aria-label="Account menu"]').trigger('click')
  await flushPromises()
  return [...document.querySelectorAll('.v-overlay .v-list-item-title')].map((e) => e.textContent)
}

afterEach(() => {
  wrapper?.unmount()
  api.apiFetch.mockReset()
})

describe('HeadNavigation', () => {
  it('links the settings under the profile, without asking the API', async () => {
    expect(await openMenu()).toEqual(['Profile', 'Settings', 'Log out'])
    expect(api.apiFetch).not.toHaveBeenCalled()
  })
})
