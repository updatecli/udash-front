import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { VApp } from 'vuetify/components'
import NotificationsView from '@/views/NotificationsView.vue'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('@/composables/api', async (importOriginal) => ({
  ...(await importOriginal()),
  apiFetch: api.apiFetch,
}))

const channels = [
  { name: 'mail', kind: 'email', takes_recipients: true, has_recipients: false },
  { name: 'hook', kind: 'webhook', takes_recipients: false, has_recipients: false },
]
const rules = [
  { source: 'config', name: 'from-config', kind: 'pullrequest', channels: ['hook'], recipients: [], spec: {} },
  { id: '1', source: 'api', name: 'payments', kind: 'pullrequest', channels: ['mail'], recipients: ['team@example.com'], spec: { labels: ['team=payments'] } },
  { id: '2', source: 'api', name: 'broken', kind: 'pullrequest', channels: ['gone'], recipients: [], spec: {}, error: 'channel "gone" is not defined' },
]

let wrapper

async function mountView(answers = {}) {
  const all = { '/notifications/rules': rules, '/notifications/channels': channels, '/pipeline/labels': { labels: [] }, ...answers }
  api.apiFetch.mockImplementation(async (path) => {
    if (all[path] instanceof Error) {
      throw all[path]
    }
    return all[path]
  })
  const Host = defineComponent({ render: () => h(VApp, () => h(NotificationsView)) })
  // The table only renders the rows which fit, and jsdom has no height.
  wrapper = mount(Host, {
    global: {
      stubs: {
        VDataTableVirtual: {
          props: ['items'],
          template: `<div><div v-for="item in items" :key="item.name" class="row">
            <slot name="item.name" :item="item" /><slot name="item.kind" :item="item" />
            <slot name="item.channels" :item="item" /><slot name="item.actions" :item="item" /></div></div>`,
        },
      },
    },
  })
  await flushPromises()
  return wrapper.findComponent(NotificationsView)
}

afterEach(() => {
  wrapper?.unmount()
  api.apiFetch.mockReset()
})

describe('NotificationsView', () => {
  it('only lets the rules of the API be changed', async () => {
    const view = await mountView()
    const [config, own, broken] = view.findAll('.row')

    expect(config.text()).toContain('Managed in the config file')
    expect(config.findAll('button')).toHaveLength(0)
    expect(own.text()).toContain('labels: team=payments')
    expect(own.text()).toContain('team@example.com')
    expect(own.find('[aria-label="Edit payments"]').exists()).toBe(true)
    expect(own.find('[aria-label="Delete payments"]').exists()).toBe(true)
    expect(broken.text()).toContain('channel "gone" is not defined')
  })

  it('asks for recipients only when a channel takes them', async () => {
    const { vm } = await mountView()
    vm.openCreateDialog()
    vm.form.name = 'x'
    vm.form.channels = ['hook']
    expect(vm.takesRecipients).toBe(false)
    expect(vm.canSave).toBe(true)

    vm.form.channels = ['mail']
    expect(vm.takesRecipients).toBe(true)
    expect(vm.canSave).toBe(false)
    vm.form.recipients = ['team@example.com']
    expect(vm.canSave).toBe(true)
  })

  it('replaces the rule being edited', async () => {
    const view = await mountView({ '/notifications/rules/1': {} })
    await view.get('[aria-label="Edit payments"]').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Email recipients')
    await view.vm.saveRule()
    expect(api.apiFetch).toHaveBeenCalledWith('/notifications/rules/1', {
      method: 'PUT',
      body: {
        name: 'payments', kind: 'pullrequest', channels: ['mail'],
        recipients: ['team@example.com'], spec: { labels: ['team=payments'] },
      },
      signInOnUnauthorized: false,
    })
  })

  it('lets a rule which lost its channel be repaired', async () => {
    const view = await mountView()
    await view.get('[aria-label="Edit broken"]').trigger('click')
    expect(view.vm.form.channels).toEqual([])
    expect(view.vm.canSave).toBe(false)
  })

  it('keeps the form open with the reason of a refusal', async () => {
    const { vm } = await mountView()
    vm.openCreateDialog()
    api.apiFetch.mockRejectedValueOnce(new Error('a rule of the configuration file has this name'))
    await vm.saveRule()
    expect(vm.ruleDialog).toBe(true)
    expect(vm.saveError).toBe('a rule of the configuration file has this name')
  })

  it('keeps the form open when the session expired', async () => {
    const { vm } = await mountView()
    vm.openCreateDialog()
    api.apiFetch.mockRejectedValueOnce(Object.assign(new Error('unauthorized'), { status: 401 }))
    await vm.saveRule()
    expect(vm.ruleDialog).toBe(true)
    expect(vm.saveError).toContain('Sign in again')
  })

  it.each([
    ['save', 'Edit payments', 'saveRule', 'ruleDialog', 'saveError'],
    ['delete', 'Delete payments', 'deleteRule', 'deleteDialog', 'deleteError'],
  ])('cannot be dismissed during a %s, so its outcome stays in its dialog', async (_, open, submit, dialog, error) => {
    const view = await mountView()
    const { vm } = view
    await view.get(`[aria-label="${open}"]`).trigger('click')
    await flushPromises()
    const cancel = () => [...document.body.querySelectorAll('.v-overlay--active button')]
      .find((button) => button.textContent.trim() === 'Cancel')
    const escape = async () => {
      // Vuetify tells which overlay is on top in a timeout.
      await new Promise((resolve) => setTimeout(resolve))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await flushPromises()
    }

    let refuse
    api.apiFetch.mockImplementationOnce(() => new Promise((_resolve, reject) => { refuse = reject }))
    const request = vm[submit]()
    await flushPromises()
    expect(cancel().disabled).toBe(true)
    await escape()
    expect(vm[dialog]).toBe(true)

    refuse(new Error('refused'))
    await request
    await flushPromises()
    expect(vm[error]).toBe('refused')
    expect(cancel().disabled).toBe(false)
    await escape()
    expect(vm[dialog]).toBe(false)
  })

  it('explains an API without notifications', async () => {
    const view = await mountView({ '/notifications/rules': Object.assign(new Error('HTTP error! status: 404'), { status: 404 }) })
    expect(view.text()).toContain('does not offer notification settings')
    expect(view.text()).not.toContain('API_BASE_URL')
  })

  it('explains that a channel is needed first', async () => {
    const view = await mountView({ '/notifications/rules': [], '/notifications/channels': [] })
    expect(view.text()).toContain('No channel is configured')
    expect(view.text()).not.toContain('New rule')
  })

  it('tells somebody else that it is for administrators', async () => {
    const view = await mountView({ '/notifications/rules': Object.assign(new Error('insufficient permission'), { status: 403 }) })
    expect(view.text()).toContain('managed by administrators')
    expect(view.text()).not.toContain('No rules yet')
  })
})
