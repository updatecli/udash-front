import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

const auth = vi.hoisted(() => ({ login: vi.fn(async () => {}) }))

vi.mock('@/composables/auth', async (importOriginal) => ({
  ...(await importOriginal()),
  login: auth.login,
}))

const pkg = {
  id: 'p-1',
  purl: 'pkg:docker/library/nginx',
  version: '1.27.0',
  skipped: false,
  usage_count: 4,
  scm_count: 3,
}

const ignored = { ...pkg, skipped: true, skipped_by: 'Pat', skipped_reason: 'CVE-2026-1', skipped_at: '2026-09-20T12:00:00Z' }

// The dialog and the menu teleport to the body in the browser. Inline, their content is
// reachable from the wrapper.
const DialogStub = { props: ['modelValue'], template: '<div v-if="modelValue" class="dialog-stub"><slot /></div>' }
const MenuStub = { template: '<div><slot name="activator" :props="{}" /><slot /></div>' }

async function mountControl(props = { pkg }) {
  vi.resetModules()
  const { default: SkipControl } = await import('@/components/inventory/SkipControl.vue')
  const wrapper = mount(SkipControl, { props, global: { stubs: { VDialog: DialogStub, VMenu: MenuStub } } })
  await flushPromises()
  return wrapper
}

afterEach(() => {
  api.apiFetch.mockReset()
  auth.login.mockClear()
  delete window.config
})

describe('SkipControl', () => {
  it('ignores a version with the reason given, says how far it reaches, and keeps the counts', async () => {
    api.apiFetch.mockResolvedValue({ ...pkg, skipped: true, skipped_reason: 'CVE', skipped_by: 'Pat', usage_count: 0, scm_count: 0 })
    const wrapper = await mountControl()

    await wrapper.get('button[aria-label="Ignore library/nginx 1.27.0"]').trigger('click')
    expect(wrapper.get('.dialog-stub').text()).toContain('used in 3 repositories')

    await wrapper.get('input').setValue('  CVE  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.apiFetch).toHaveBeenCalledWith('/inventory/packages/p-1', {
      method: 'PATCH',
      body: { skipped: true, reason: 'CVE' },
      signInOnUnauthorized: false,
    })
    expect(wrapper.emitted('updated')[0][0]).toMatchObject({ skipped: true, skipped_reason: 'CVE', skipped_by: 'Pat', scm_count: 3, usage_count: 4 })
  })

  it('shows who ignored a version and why, without hovering, and stops ignoring it', async () => {
    api.apiFetch.mockResolvedValue({ ...pkg, skipped: false })
    const wrapper = await mountControl({ pkg: ignored })

    expect(wrapper.text()).toContain('Ignored by Pat')
    expect(wrapper.text()).toContain('CVE-2026-1')
    const stop = wrapper.findAll('button').find((button) => button.text() === 'Stop ignoring')
    await stop.trigger('click')
    await flushPromises()

    expect(api.apiFetch.mock.calls[0][1].body).toEqual({ skipped: false })
    expect(wrapper.emitted('updated')[0][0]).toMatchObject({ skipped: false, skipped_by: '' })
  })

  it('undoes a stop with the reason it had', async () => {
    api.apiFetch.mockResolvedValue({ ...pkg, skipped: false })
    const wrapper = await mountControl({ pkg: ignored })

    await wrapper.findAll('button').find((button) => button.text() === 'Stop ignoring').trigger('click')
    await flushPromises()
    await wrapper.setProps({ pkg: wrapper.emitted('updated')[0][0] })
    expect(wrapper.text()).toContain('No longer ignored.')

    api.apiFetch.mockResolvedValue({ ...ignored })
    await wrapper.findAll('button').find((button) => button.text() === 'Undo').trigger('click')
    await flushPromises()

    expect(api.apiFetch.mock.calls[1][1].body).toEqual({ skipped: true, reason: 'CVE-2026-1' })
  })

  it('keeps the dialog and the reason when the API wants a session, and offers to sign in', async () => {
    window.config = { AUTH_ENABLED: 'true', AUTH_VISIBILITY: 'public' }
    api.apiFetch.mockRejectedValue(Object.assign(new Error('unauthorized'), { status: 401 }))
    const wrapper = await mountControl()

    await wrapper.get('button[aria-label="Ignore library/nginx 1.27.0"]').trigger('click')
    await wrapper.get('input').setValue('broken release')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('.skip-control__dialog-error').text()).toBe('Sign in to ignore library/nginx 1.27.0. Sign in')
    expect(wrapper.get('input').element.value).toBe('broken release')
    expect(auth.login).not.toHaveBeenCalled()
    expect(wrapper.emitted('updated')).toBeUndefined()
  })
})
