<template>
  <!-- How many packages a repository uses behind what its pipeline found, and the most
       severe advisories affecting the versions in use. It sits apart from "Needs
       attention": it counts packages from the inventory, not pipelines or pull requests,
       and most of these updates are already handled, waiting to be merged or failing in
       the queue above. Only the top severity found is counted, so the home page tells
       what matters most without listing every grade. Each row shows once its request
       answers with something to tell; a failed request leaves it out. -->
  <section v-if="packages > 0 || advisories" :aria-labelledby="headingId">
    <h2 :id="headingId" class="text-headline-medium font-weight-bold mb-4">Package updates</h2>
    <div class="package-updates">
      <div v-if="packages > 0" class="package-updates__row">
        <v-icon icon="mdi-arrow-up-bold-circle-outline" color="primary" aria-hidden="true"></v-icon>
        <span class="package-updates__text text-body-medium">
          <span class="text-mono font-weight-medium">{{ packages.toLocaleString() }}</span>
          {{ packages === 1 ? 'package has' : 'packages have' }} an update available
        </span>
        <v-btn variant="text" size="small" color="primary" :to="updatesLink">Review updates</v-btn>
      </div>
      <div v-if="advisories" class="package-updates__row">
        <v-icon icon="mdi-shield-bug" :class="advisoryTone" aria-hidden="true"></v-icon>
        <span class="package-updates__text text-body-medium">
          <span class="text-mono font-weight-medium">{{ advisories.count.toLocaleString() }}</span>
          {{ advisoryLabel }}
        </span>
        <v-btn variant="text" size="small" color="primary" :to="advisoriesLink">Review advisories</v-btn>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { apiFetch } from '@/composables/api'
import { encodeFilterState } from '@/composables/filter'
import { dateRangeWindow, getMaxDateStep } from '@/composables/date'
import { useLiveRefresh } from '@/composables/live'
import { severityOption } from '@/composables/vulnerability'

defineProps({
  headingId: { type: String, default: 'package-updates' },
})

// The inventory's "Update available" view over the whole history it serves, so the
// count here and the list behind the link are the same.
const INVENTORY_RANGE = [0, getMaxDateStep()]
const updatesLink = { path: '/inventory', query: { filter: encodeFilterState({ dateRange: INVENTORY_RANGE, outdated: 'outdated' }) } }

const packages = ref(0)
let generation = 0

// loadUpdates counts the packages with an update available, reading the total only.
// It counts packages, not branches: the API counts a package once per branch behind,
// and no distinct number of branches.
async function loadUpdates() {
  const current = ++generation
  const range = dateRangeWindow(INVENTORY_RANGE)

  try {
    const data = await apiFetch('/inventory/purls/search', {
      method: 'POST',
      body: { outdated: true, start_time: range.start, end_time: range.end, limit: 1, page: 1, scm_limit: 1 },
    })
    if (current !== generation) return

    packages.value = data?.total_count || 0
  } catch (error) {
    // The count is context: an instance without the inventory, or a refused request,
    // just leaves the section out, and a failed refresh keeps the last count.
    console.warn('Unable to count the available updates', error)
  }
}

// advisories holds the most severe advisories affecting versions in use, as
// { severity, count }: only the top severity found, so the home page tells what matters
// most without listing every grade. Null while nothing affects them or the request fails.
const advisories = ref(null)
let advisoryGeneration = 0

const advisoriesLink = computed(() => ({
  path: '/vulnerabilities',
  query: { filter: encodeFilterState({ severities: advisories.value ? [advisories.value.severity] : [] }) },
}))

const advisoryLabel = computed(() => {
  const a = advisories.value
  if (!a) return ''
  const noun = a.count === 1 ? 'advisory affects' : 'advisories affect'
  return a.severity === 'unknown'
    ? `${noun.replace(/^(\S+)/, '$1 of unknown severity')} packages in use`
    : `${severityOption(a.severity).title.toLowerCase()}-severity ${noun} packages in use`
})

// Red for a critical or high advisory, amber for the others, neutral when unrated.
const advisoryTone = computed(() => {
  const severity = advisories.value?.severity
  if (severity === 'critical' || severity === 'high') return 'text-error'
  if (severity === 'medium' || severity === 'low') return 'text-warning'
  return 'text-medium-emphasis'
})

// loadAdvisories reads the most severe advisory affecting a version in use, the search
// listing the most severe first, then counts the advisories of that severity.
async function loadAdvisories() {
  const current = ++advisoryGeneration
  try {
    const top = await apiFetch('/vulnerabilities/search', { method: 'POST', body: { role: 'in_use', limit: 1, page: 1 } })
    const severity = top?.vulnerabilities?.[0]?.severity
    if (!severity) {
      if (current === advisoryGeneration) advisories.value = null
      return
    }
    const level = severityOption(severity).value
    const data = await apiFetch('/vulnerabilities/search', { method: 'POST', body: { role: 'in_use', severities: [level], limit: 1, page: 1 } })
    if (current !== advisoryGeneration) return
    advisories.value = data?.total_count ? { severity: level, count: data.total_count } : null
  } catch (error) {
    // Like the update count: an instance without vulnerability data leaves it out.
    console.warn('Unable to count the advisories', error)
  }
}

loadUpdates()
loadAdvisories()
useLiveRefresh(() => {
  loadUpdates()
  loadAdvisories()
})
</script>

<style scoped>
.package-updates {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.package-updates__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 8px 8px 8px 16px;
}

.package-updates__row + .package-updates__row {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.package-updates__text {
  flex: 1 1 16rem;
}
</style>
