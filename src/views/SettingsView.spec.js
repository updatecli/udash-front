import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { VApp } from 'vuetify/components'
import { RouterView } from 'vue-router'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))
vi.mock('@/composables/runtime', async (importOriginal) => ({ ...(await importOriginal()), isAuthEnabled: true }))
vi.mock('@/composables/auth', async (importOriginal) => ({ ...(await importOriginal()), authGuard: () => true }))

let wrapper

// The app's own router, so its nested routes are tested too.
async function open(path) {
  api.apiFetch.mockImplementation(async (url, { method } = {}) => {
    if (url === '/whoami') return { permission: 'admin' }
    if (method === 'POST') return { token: 'udash_pat_once' }
    return []
  })
  const { default: router } = await import('@/router')
  await router.push(path)
  const Host = defineComponent({ render: () => h(VApp, () => h(RouterView)) })
  wrapper = mount(Host, { global: { plugins: [router] } })
  await flushPromises()
  return router
}

afterEach(() => {
  wrapper?.unmount()
  api.apiFetch.mockReset()
})

describe('SettingsView', () => {
  it('opens on the API tokens and links both tabs', async () => {
    const router = await open('/profile/settings')
    expect(router.currentRoute.value.path).toBe('/profile/tokens')
    expect(router.currentRoute.value.meta.requiresAuth).toBe(true)
    expect(wrapper.findAll('h1').map((e) => e.text())).toEqual(['Settings'])
    expect(wrapper.findAll('.v-tab').map((e) => e.attributes('href'))).toEqual(['/profile/tokens', '/profile/notifications'])
    expect(wrapper.text()).toContain('No tokens yet')
  })

  it('opens the notifications from their own url', async () => {
    await open('/profile/notifications')
    expect(wrapper.text()).toContain('No channel is configured')
    expect(wrapper.text()).not.toContain('No tokens yet')
  })

  it('still shows a new token after a look at the other tab', async () => {
    const router = await open('/profile/tokens')
    await wrapper.findComponent({ name: 'TokensView' }).vm.createToken()
    await flushPromises()
    expect(wrapper.text()).toContain('udash_pat_once')

    await router.push('/profile/notifications')
    await flushPromises()
    expect(wrapper.text()).not.toContain('udash_pat_once')

    await router.push('/profile/tokens')
    await flushPromises()
    expect(wrapper.text()).toContain('udash_pat_once')
  })
})
