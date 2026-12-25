<template>
  <!-- Shown to every viewer. Only the API knows whether ignoring a version needs a
       sign-in, and describeChangeError explains a refusal inline.

       The API calls an ignored version "skipped". The interface says "ignore", which is
       Updatecli's own word for it, because "skipped" already means the "-" pipeline
       result here. -->
  <span class="skip-control">
    <!-- Ignored: the chip opens who ignored it, when and why, with the way back. A menu
         rather than a tooltip, so it works on touch, and stopping is one deliberate step
         away instead of a button next to the chip. -->
    <v-menu v-if="pkg.skipped" v-model="detailsOpen" location="bottom end" :close-on-content-click="false">
      <template #activator="{ props: menu }">
        <v-chip
          v-bind="menu"
          size="small"
          variant="outlined"
          prepend-icon="mdi-eye-off-outline"
          append-icon="mdi-menu-down"
          class="skip-control__chip"
          :aria-label="`Ignored: ${subject}. Show details`"
        >Ignored</v-chip>
      </template>
      <v-card max-width="360" class="skip-control__details">
        <v-card-text>
          <p class="text-body-medium mb-2">
            Ignored<template v-if="pkg.skipped_by"> by <strong>{{ pkg.skipped_by }}</strong></template><template v-if="pkg.skipped_at">, <span :title="formatAbsoluteDate(pkg.skipped_at)">{{ toRelativeTime(pkg.skipped_at, now) }}</span></template>.
          </p>
          <p v-if="pkg.skipped_reason" class="skip-control__reason text-body-medium mb-0">{{ pkg.skipped_reason }}</p>
          <p v-else class="text-body-medium text-medium-emphasis mb-0">No reason given.</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn
            variant="text"
            prepend-icon="mdi-eye-outline"
            :loading="busy"
            @click="stopIgnoring"
          >Stop ignoring</v-btn>
        </v-card-actions>
      </v-card>
    </v-menu>

    <!-- Most versions are not ignored, so the action stays quiet until a row is read. -->
    <v-btn
      v-else
      variant="text"
      size="small"
      class="text-medium-emphasis"
      prepend-icon="mdi-eye-off-outline"
      :loading="busy && !dialog"
      :aria-label="`Ignore ${subject}`"
      @click="openDialog"
    >Ignore</v-btn>

    <span v-if="changeError && !dialog" class="skip-control__message text-body-small text-error" role="status">
      {{ changeError.text }}
      <button v-if="changeError.signIn" type="button" class="skip-control__link" @click="signIn">Sign in</button>
    </span>

    <span v-else-if="lastChange" class="skip-control__message text-body-small" role="status">
      {{ lastChange.skipped ? 'Ignored.' : 'No longer ignored.' }}
      <button type="button" class="skip-control__link" :disabled="busy" @click="undo">Undo</button>
    </span>

    <v-dialog v-model="dialog" max-width="480">
      <v-card>
        <v-card-title class="text-title-large text-wrap">Ignore {{ subject }}?</v-card-title>
        <v-form @submit.prevent="confirm">
          <v-card-text>
            <p class="mb-4">
              Updatecli pipelines will ignore this version<template v-if="repositoryCount > 0">,
              which is used in <strong>{{ repositoryCount.toLocaleString() }} {{ repositoryCount === 1 ? 'repository' : 'repositories' }}</strong></template>.
              Udash records who ignored it and when.
            </p>
            <v-text-field
              v-model="reason"
              variant="outlined"
              label="Reason (optional)"
              hint="Such as a known vulnerability or a broken release"
              persistent-hint
              autofocus
            ></v-text-field>
            <!-- A refusal stays in the dialog, with the reason, so signing in or trying
                 again does not mean typing it twice. -->
            <p v-if="changeError" class="skip-control__dialog-error text-body-medium text-error mt-4 mb-0" role="alert">
              {{ changeError.text }}
              <button v-if="changeError.signIn" type="button" class="skip-control__link" @click="signIn">Sign in</button>
            </p>
          </v-card-text>
          <v-card-actions>
            <v-spacer></v-spacer>
            <v-btn variant="text" @click="dialog = false">Cancel</v-btn>
            <v-btn type="submit" variant="flat" color="primary" :loading="busy">Ignore version</v-btn>
          </v-card-actions>
        </v-form>
      </v-card>
    </v-dialog>
  </span>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { apiFetch } from '@/composables/api'
import { currentReturnTo, login, useAuth } from '@/composables/auth'
import { describeChangeError } from '@/composables/change'
import { formatAbsoluteDate, toRelativeTime } from '@/composables/date'
import { parsePurl, shortenValue } from '@/composables/inventory'
import { useNow } from '@/composables/live'

// SkipControl ignores an inventory package version, or stops ignoring it. It takes the
// package as the API returns it and emits the updated one, so a host keeps its own list
// in step without fetching it again.
const props = defineProps({
  pkg: { type: Object, required: true },
})

const emit = defineEmits(['updated'])

const { isAuthenticated } = useAuth()
const now = useNow()

const dialog = ref(false)
const detailsOpen = ref(false)
const reason = ref('')
const busy = ref(false)
const changeError = ref(null)
// lastChange is what the last successful change replaced, so Undo can put it back.
const lastChange = ref(null)

const subject = computed(() => {
  const name = parsePurl(props.pkg.purl)?.name || props.pkg.purl
  return `${name} ${shortenValue(props.pkg.version, 32)}`
})

// Only searches fill the counts in: zero means unknown here, not unused.
const repositoryCount = computed(() => Number(props.pkg.scm_count) || 0)

// The reason survives a refusal: it is cleared once a change goes through.
watch(dialog, (open) => {
  if (!open && !busy.value) {
    changeError.value = null
  }
})

function openDialog() {
  changeError.value = null
  lastChange.value = null
  dialog.value = true
}

function confirm() {
  change({ skipped: true, reason: reason.value.trim() })
}

function stopIgnoring() {
  change({ skipped: false })
}

// undo puts back what the last change replaced, its reason included.
function undo() {
  const previous = lastChange.value?.previous
  if (!previous) {
    return
  }
  change({ skipped: previous.skipped, reason: previous.skipped_reason || '' }, { isUndo: true })
}

async function change({ skipped, reason: why = '' }, { isUndo = false } = {}) {
  const previous = {
    skipped: props.pkg.skipped,
    skipped_reason: props.pkg.skipped_reason || '',
  }
  const what = `${skipped ? 'ignore' : 'stop ignoring'} ${subject.value}`

  busy.value = true
  changeError.value = null

  try {
    const body = { skipped }
    if (skipped && why) {
      body.reason = why
    }

    const updated = await apiFetch(`/inventory/packages/${encodeURIComponent(props.pkg.id)}`, {
      method: 'PATCH',
      body,
      signInOnUnauthorized: false,
    })

    dialog.value = false
    detailsOpen.value = false
    reason.value = ''
    lastChange.value = isUndo ? null : { skipped, previous }

    // Only the mark is taken from the answer: its counts are zero, since only a search
    // fills them in.
    emit('updated', {
      ...props.pkg,
      skipped: updated?.skipped ?? skipped,
      skipped_reason: updated?.skipped_reason || '',
      skipped_by: updated?.skipped_by || '',
      skipped_at: updated?.skipped_at || null,
    })
  } catch (failure) {
    detailsOpen.value = false
    changeError.value = describeChangeError(failure, what, isAuthenticated.value)
  } finally {
    busy.value = false
  }
}

// signIn returns to this page after login so the reader can try again.
function signIn() {
  login(currentReturnTo()).catch(() => {
    changeError.value = { text: 'Could not reach the sign-in page. Try again in a moment.' }
  })
}
</script>

<style scoped>
.skip-control {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.skip-control__message {
  flex-basis: 100%;
}

.skip-control__reason {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.skip-control__link {
  color: rgb(var(--v-theme-primary));
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.skip-control__link:disabled {
  opacity: var(--v-disabled-opacity);
  cursor: default;
}
</style>
