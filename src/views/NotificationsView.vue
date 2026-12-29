<template>
  <div>
    <section class="pb-8">
      <div class="d-flex align-center flex-wrap ga-4 mb-6">
        <p class="settings-description text-body-medium text-medium-emphasis mb-0">
          Tell people about pull requests as they open, or send them a digest. A rule says what
          to send, and to which channels. The channels, along with their credentials, are
          defined in the configuration file of the server.
        </p>
        <v-spacer></v-spacer>
        <v-btn
          v-if="channels.length > 0"
          color="primary"
          prepend-icon="mdi-plus"
          @click="openCreateDialog"
        >
          New rule
        </v-btn>
      </div>

      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">
        {{ error }}
      </v-alert>

      <v-alert
        v-if="loaded && channels.length === 0"
        type="info"
        variant="tonal"
        density="compact"
        class="mb-4"
      >
        No channel is configured, so nothing can be sent. Add one under
        <code>notification.channels</code> in the configuration file of the server, then restart it.
      </v-alert>

      <v-card v-if="loading || loaded" variant="flat" class="pa-4 pa-sm-6">
        <div v-if="loading" class="text-center py-8">
          <v-progress-circular indeterminate size="48"></v-progress-circular>
        </div>

        <div v-else-if="rules.length === 0" class="text-center py-8">
          <v-icon size="96" class="text-medium-emphasis" aria-hidden="true">mdi-bell-outline</v-icon>
          <h2 class="text-headline-small mt-6 mb-2 font-weight-medium">No rules yet</h2>
          <p class="text-body-medium text-medium-emphasis">Nobody is notified until there is one.</p>
        </div>

        <v-data-table-virtual
          v-else
          :headers="headers"
          :items="rules"
          mobile-breakpoint="sm"
          fixed-header
          max-height="600px"
        >
          <template v-slot:item.name="{ item }">
            <div>{{ item.name }}</div>
            <div v-if="item.source === 'config'" class="text-body-small text-medium-emphasis">
              Managed in the config file
            </div>
            <div v-if="item.error" class="text-body-small text-error" role="alert">
              Not running: {{ item.error }}
            </div>
          </template>

          <template v-slot:item.kind="{ item }">
            <div>{{ ruleKindTitle(item.kind) }}</div>
            <div class="text-body-small text-medium-emphasis rule-details">{{ describeRule(item) }}</div>
          </template>

          <template v-slot:item.channels="{ item }">
            <v-chip v-for="channel in item.channels" :key="channel" size="x-small" class="mr-1" label>
              {{ channel }}
            </v-chip>
            <div v-if="item.recipients.length > 0" class="text-body-small text-medium-emphasis rule-details">
              {{ item.recipients.join(', ') }}
            </div>
          </template>

          <template v-slot:item.actions="{ item }">
            <div v-if="item.source === 'api'" class="d-flex justify-end">
              <v-btn
                icon="mdi-pencil"
                size="small"
                variant="text"
                :aria-label="`Edit ${item.name}`"
                @click="openEditDialog(item)"
              ></v-btn>
              <v-btn
                icon="mdi-delete"
                size="small"
                variant="text"
                :aria-label="`Delete ${item.name}`"
                @click="confirmDelete(item)"
              ></v-btn>
            </div>
          </template>
        </v-data-table-virtual>
      </v-card>
    </section>

    <!-- Create and edit -->
    <v-dialog v-model="ruleDialog" :persistent="saving" max-width="600" scrollable>
      <v-card>
        <v-card-title>{{ editing ? 'Edit rule' : 'New rule' }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="form.name"
            label="Name"
            placeholder="payments"
            variant="outlined"
            autofocus
            class="mb-2"
          ></v-text-field>

          <v-select
            v-model="form.kind"
            :items="kinds"
            label="Send"
            variant="outlined"
            class="mb-2"
          ></v-select>

          <template v-if="form.kind === 'digest'">
            <v-text-field
              v-model="form.schedule"
              label="Schedule"
              hint="A cron expression: 0 9 * * 1 is every Monday at 9:00."
              persistent-hint
              variant="outlined"
              class="mb-4"
            ></v-text-field>
            <v-text-field
              v-model="form.timezone"
              label="Timezone"
              placeholder="Europe/Brussels"
              variant="outlined"
              class="mb-2"
            ></v-text-field>
          </template>

          <v-select
            v-model="form.channels"
            :items="channels"
            item-title="name"
            item-value="name"
            label="Channels"
            multiple
            chips
            variant="outlined"
            class="mb-2"
          ></v-select>

          <v-combobox
            v-if="takesRecipients"
            v-model="form.recipients"
            label="Email recipients"
            :hint="needsRecipients
              ? 'Press Enter after each address.'
              : 'Press Enter after each address. Leave it empty to use the ones of the channel.'"
            persistent-hint
            multiple
            chips
            closable-chips
            variant="outlined"
            class="mb-4"
          ></v-combobox>

          <v-combobox
            v-model="form.labels"
            :items="labelSuggestions"
            label="Pipeline labels"
            placeholder="team=payments"
            hint="key=value, or key alone for any value. A pipeline must have all of them."
            persistent-hint
            multiple
            chips
            closable-chips
            variant="outlined"
            class="mb-4"
          ></v-combobox>

          <v-combobox
            v-model="form.repositories"
            label="Repositories"
            placeholder="https://github.com/org/repository"
            hint="Leave it empty for every repository."
            persistent-hint
            multiple
            chips
            closable-chips
            variant="outlined"
            class="mb-4"
          ></v-combobox>

          <v-select
            v-if="form.kind === 'pullrequest'"
            v-model="form.results"
            :items="results"
            :item-props="true"
            label="Pipeline results"
            hint="Leave it empty for any result."
            persistent-hint
            multiple
            chips
            variant="outlined"
          ></v-select>
          <v-checkbox
            v-else
            v-model="form.sendEmpty"
            label="Send it even with nothing to list"
            density="compact"
            hide-details
          ></v-checkbox>

          <p class="text-body-small text-medium-emphasis mt-4 mb-0">
            Pull requests which are already open when a rule is added or changed are not sent.
          </p>

          <v-alert v-if="saveError" type="error" variant="tonal" density="compact" class="mt-4">
            {{ saveError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn variant="text" :disabled="saving" @click="ruleDialog = false">Cancel</v-btn>
          <v-btn color="primary" :loading="saving" :disabled="!canSave" @click="saveRule">
            {{ editing ? 'Save' : 'Create' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Delete -->
    <v-dialog v-model="deleteDialog" :persistent="deletingBusy" max-width="440">
      <v-card>
        <v-card-title>Delete this rule?</v-card-title>
        <v-card-text>
          <strong>{{ deleting?.name }}</strong> stops sending anything. This cannot be undone.
          <v-alert v-if="deleteError" type="error" variant="tonal" density="compact" class="mt-4">
            {{ deleteError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn variant="text" :disabled="deletingBusy" @click="deleteDialog = false">Cancel</v-btn>
          <v-btn color="error" :loading="deletingBusy" @click="deleteRule">Delete</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script>
import { apiFetch, describeLoadError } from '@/composables/api';
import { PIPELINE_RESULTS } from '@/composables/status';
import {
  RULE_KINDS,
  describeRule,
  emptyRuleForm,
  formToRequest,
  ruleKindTitle,
  ruleToForm,
} from '@/composables/notification';

export default {
  name: 'NotificationsView',
  data: () => ({
    rules: [],
    channels: [],
    labelSuggestions: [],
    loading: true,
    loaded: false,
    error: null,

    ruleDialog: false,
    editing: null,
    form: emptyRuleForm(),
    saving: false,
    saveError: null,

    deleteDialog: false,
    deleting: null,
    deletingBusy: false,
    deleteError: null,

    kinds: RULE_KINDS,
    results: PIPELINE_RESULTS,
    headers: [
      { title: 'Name', key: 'name', align: 'start' },
      { title: 'Sends', key: 'kind', align: 'start' },
      { title: 'To', key: 'channels', align: 'start', sortable: false },
      { title: '', key: 'actions', align: 'end', width: '112px', sortable: false },
    ],
  }),
  computed: {
    addressedChannels() {
      return this.channels.filter((c) => c.takes_recipients && this.form.channels.includes(c.name));
    },
    takesRecipients() {
      return this.addressedChannels.length > 0;
    },
    needsRecipients() {
      return this.addressedChannels.some((c) => !c.has_recipients);
    },
    canSave() {
      return this.form.name.trim() !== '' &&
        this.form.channels.length > 0 &&
        (!this.needsRecipients || this.form.recipients.length > 0);
    },
  },
  async created() {
    await this.load();
  },

  methods: {
    describeRule,
    ruleKindTitle,

    async load() {
      this.loading = true;
      try {
        const [rules, channels] = await Promise.all([
          apiFetch('/notifications/rules'),
          apiFetch('/notifications/channels'),
        ]);
        this.rules = rules || [];
        this.channels = channels || [];
        this.loaded = true;
        this.error = null;
      } catch (error) {
        console.error('Error fetching notification rules:', error);
        this.loaded = false;
        this.error = this.describeNotificationsError(error);
      }
      this.loading = false;
    },

    describeNotificationsError(error) {
      if (error.status === 403) {
        return 'Notifications are managed by administrators. Ask one for the admin permission.';
      }
      // The API only has these routes when it runs with authentication.
      if (error.status === 404) {
        return 'This Udash API does not offer notification settings. It needs a version which supports them, with authentication enabled.';
      }
      return describeLoadError(error, 'the notifications');
    },

    // An expired session is told in the dialog, rather than by a redirect losing the form.
    describeChangeError(error) {
      return error.status === 401
        ? 'The Udash API did not accept your session. Sign in again, then retry.'
        : error.message;
    },

    // The suggestions only help: a label no pipeline has yet can be typed in too.
    async loadLabels() {
      try {
        const data = await apiFetch('/pipeline/labels', { signInOnUnauthorized: false });
        const labels = (data?.labels || []).map((l) => `${l.key}=${l.value}`);
        this.labelSuggestions = [...new Set(labels)].sort();
      } catch (error) {
        console.error('Error fetching labels:', error);
      }
    },

    openCreateDialog() {
      this.openDialog(null, emptyRuleForm());
    },

    openEditDialog(rule) {
      const form = ruleToForm(rule);
      // The menu does not show a channel which left the configuration, so it could not be
      // removed, and the API refuses it.
      form.channels = form.channels.filter((name) => this.channels.some((c) => c.name === name));
      this.openDialog(rule, form);
    },

    openDialog(rule, form) {
      this.editing = rule;
      this.form = form;
      this.saveError = null;
      this.ruleDialog = true;
      this.loadLabels();
    },

    // The dialogs cannot be dismissed during a request, so its outcome never lands in another one.
    async saveRule() {
      this.saving = true;
      this.saveError = null;
      try {
        await apiFetch(this.editing ? `/notifications/rules/${this.editing.id}` : '/notifications/rules', {
          method: this.editing ? 'PUT' : 'POST',
          body: formToRequest(this.form, this.takesRecipients),
          signInOnUnauthorized: false,
        });
      } catch (error) {
        console.error('Error saving notification rule:', error);
        this.saveError = this.describeChangeError(error);
        return;
      } finally {
        this.saving = false;
      }
      this.ruleDialog = false;
      await this.load();
    },

    confirmDelete(rule) {
      this.deleting = rule;
      this.deleteError = null;
      this.deleteDialog = true;
    },

    async deleteRule() {
      this.deletingBusy = true;
      try {
        await apiFetch(`/notifications/rules/${this.deleting.id}`, {
          method: 'DELETE',
          signInOnUnauthorized: false,
        });
      } catch (error) {
        console.error('Error deleting notification rule:', error);
        this.deleteError = this.describeChangeError(error);
        return;
      } finally {
        this.deletingBusy = false;
      }
      this.deleteDialog = false;
      await this.load();
    },
  },
};
</script>

<style scoped>
/* Wide enough to read, narrow enough to leave the button on the same line. */
.settings-description {
  flex: 1 1 320px;
  max-width: 75ch;
}

/* Addresses and urls are long unbreakable strings: wrap them rather than widen the table. */
.rule-details {
  overflow-wrap: anywhere;
}
</style>
