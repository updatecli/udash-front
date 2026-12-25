<template>
  <!-- How many packages a repository uses behind what its pipeline found. It sits apart
       from "Needs attention": it counts packages from the inventory, not pipelines or
       pull requests, and most of these updates are already handled, waiting to be merged
       or failing in the queue above. Nothing shows until the inventory answers, or when
       nothing is behind or the request fails. -->
  <section v-if="packages > 0" :aria-labelledby="headingId">
    <h2 :id="headingId" class="text-headline-medium font-weight-bold mb-4">Package updates</h2>
    <div class="package-updates">
      <v-icon icon="mdi-arrow-up-bold-circle-outline" color="primary" aria-hidden="true"></v-icon>
      <span class="package-updates__text text-body-medium">
        <span class="text-mono font-weight-medium">{{ packages.toLocaleString() }}</span>
        {{ packages === 1 ? 'package has' : 'packages have' }} an update available
      </span>
      <v-btn variant="text" size="small" color="primary" :to="updatesLink">Review updates</v-btn>
    </div>
  </section>
</template>

<script setup>
import { ref } from 'vue'
import { apiFetch } from '@/composables/api'
import { encodeFilterState } from '@/composables/filter'
import { dateRangeWindow, getMaxDateStep } from '@/composables/date'
import { useLiveRefresh } from '@/composables/live'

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

loadUpdates()
useLiveRefresh(loadUpdates)
</script>

<style scoped>
.package-updates {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 8px 8px 8px 16px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 4px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.package-updates__text {
  flex: 1 1 16rem;
}
</style>
