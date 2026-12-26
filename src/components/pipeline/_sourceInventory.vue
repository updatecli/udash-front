<template>
  <!-- The inventory entries of the package a source follows, for this pipeline: the
       versions its sources found available, the one this report found first. -->
  <v-card variant="flat" class="mb-4 source-inventory">
    <v-card-title class="d-flex align-center flex-wrap ga-2 pb-2">
      <v-icon class="mr-1" aria-hidden="true">mdi-package-variant-closed</v-icon>
      Package
      <v-spacer></v-spacer>
      <v-btn variant="text" :to="inventoryLink({ purl })" append-icon="mdi-arrow-right">Inventory</v-btn>
    </v-card-title>
    <v-card-text class="pt-0">
      <p class="source-inventory__purl text-mono text-body-medium mb-3">{{ purl }}</p>

      <v-progress-linear v-if="packages === null && !loadError" indeterminate height="2" aria-label="Loading the inventory"></v-progress-linear>

      <LoadError
        v-else-if="loadError"
        compact
        title="The inventory could not be loaded"
        :message="loadError"
        @retry="load"
      />

      <template v-else>
        <ul v-if="packages.length > 0" class="source-inventory__versions">
          <li v-for="pkg in sortedPackages" :key="pkg.id" class="source-inventory__version">
            <span class="text-mono font-weight-medium">{{ pkg.version }}</span>
            <span class="text-body-small text-medium-emphasis">
              <template v-if="isFoundByReport(pkg)">found by this report</template>
              <template v-else>found {{ toRelativeTime(pkg.last_pipeline_report_at, now) }}</template>
            </span>
            <!-- Whatever role the version has elsewhere: the link shows every advisory of it. -->
            <VulnerabilityStatus :versions="[pkg]" :purl="purl" role="any" />
            <SkipControl :pkg="pkg" class="source-inventory__skip" @updated="replace" />
          </li>
        </ul>
        <p v-if="hiddenCount > 0" class="text-body-small text-medium-emphasis mb-2">
          {{ hiddenCount.toLocaleString() }} older {{ hiddenCount === 1 ? 'version is' : 'versions are' }} in the
          <router-link :to="inventoryLink({ purl })">inventory</router-link>.
        </p>
        <p v-if="!hasReportVersion" class="text-body-small text-medium-emphasis mb-0">
          <template v-if="foundVersion && lookupFailed">The version this report found, <span class="text-mono">{{ foundVersion }}</span>, could not be looked up in the inventory. <v-btn variant="text" size="small" class="source-inventory__retry" @click="load">Try again</v-btn></template>
          <template v-else-if="foundVersion">The version this report found, <span class="text-mono">{{ foundVersion }}</span>, is not in the inventory.</template>
          <template v-else>This source did not report a version.</template>
          <template v-if="packages.length > 0"> The versions above are the ones this pipeline found most recently.</template>
        </p>
      </template>
    </v-card-text>
  </v-card>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import LoadError from '@/components/LoadError.vue'
import SkipControl from '@/components/inventory/SkipControl.vue'
import VulnerabilityStatus from '@/components/vulnerability/VulnerabilityStatus.vue'
import { apiFetch, describeLoadError } from '@/composables/api'
import { toRelativeTime } from '@/composables/date'
import { inventoryLink, sameVersion } from '@/composables/inventory'
import { useNow } from '@/composables/live'

const props = defineProps({
  // purl is the package URL the source reported.
  purl: { type: String, required: true },
  // pipelineId is the ID of the pipeline in its report, which the inventory records.
  pipelineId: { type: String, default: '' },
  // found lists what the source found, before and after its transformers. The inventory
  // keeps whichever of the two is the version.
  found: { type: Array, default: () => [] },
})

const now = useNow()
const packages = ref(null)
const loadError = ref(null)
// lookupFailed tells the version this report found could not be looked up: unknown, not
// absent.
const lookupFailed = ref(false)
// total is how many versions this pipeline found, of which the card shows the newest.
const total = ref(0)

const hiddenCount = computed(() => Math.max(0, total.value - (packages.value || []).length))

const foundVersion = computed(() => props.found.find((value) => typeof value === 'string' && value.trim()) || '')

function isFoundByReport(pkg) {
  return props.found.some((value) => sameVersion(value, pkg.version))
}

const hasReportVersion = computed(() => (packages.value || []).some(isFoundByReport))

const sortedPackages = computed(() => [...(packages.value || [])]
  .sort((a, b) => Number(isFoundByReport(b)) - Number(isFoundByReport(a))))

// replace puts a version SkipControl changed back in the list. A reload under way has
// emptied it, and brings the change along when it answers.
function replace(updated) {
  if (!packages.value) {
    return
  }
  // The answer of a change carries no vulnerability status, which only searches give.
  packages.value = packages.value.map((pkg) => (pkg.id === updated.id ? { ...updated, vulnerability: updated.vulnerability ?? pkg.vulnerability } : pkg))
}

// generation numbers the loads: the purl or pipeline can change while one is under way,
// and only the answers of the last one may land.
let generation = 0

async function load() {
  const current = ++generation
  loadError.value = null
  lookupFailed.value = false
  packages.value = null

  const body = { purl: props.purl, role: 'available', limit: 10 }
  if (props.pipelineId) {
    body.pipeline_id = props.pipelineId
  }

  try {
    const data = await apiFetch('/inventory/packages/search', { method: 'POST', body })
    if (current !== generation) return
    let found = data?.packages || []
    total.value = data?.total_count || found.length

    // An older report can have found a version outside the newest ten: ask for it by
    // name before saying it is not in the inventory.
    // Either value can be the version, depending on the transformers, and the API
    // refuses one that does not look like a version: a refusal only means "not this one".
    const candidates = [...new Set(props.found.filter((value) => typeof value === 'string' && value.trim()))]
    for (const candidate of candidates) {
      if (found.some(isFoundByReport)) {
        break
      }
      try {
        const own = await apiFetch('/inventory/packages/search', {
          method: 'POST',
          body: { ...body, version: candidate, limit: 1 },
        })
        if (current !== generation) return
        found = [...(own?.packages || []), ...found.filter((pkg) => !(own?.packages || []).some((o) => o.id === pkg.id))]
      } catch (error) {
        // A refusal means not a version the inventory could hold: the next candidate,
        // such as the transformed value, may be. Anything else leaves it unknown.
        if (current !== generation) return
        if (error?.status !== 400) {
          lookupFailed.value = true
        }
      }
    }

    if (current !== generation) return
    if (found.some(isFoundByReport)) {
      lookupFailed.value = false
    }
    packages.value = found
  } catch (error) {
    if (current !== generation) return
    loadError.value = describeLoadError(error, 'the inventory of this package')
  }
}

onMounted(load)
watch(() => [props.purl, props.pipelineId], load)
</script>

<style scoped>
.source-inventory__purl {
  overflow-wrap: anywhere;
}

.source-inventory__versions {
  list-style: none;
  margin: 0 0 8px;
  padding: 0;
}

.source-inventory__version {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  padding: 4px 0;
}

.source-inventory__version + .source-inventory__version {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.source-inventory__retry {
  vertical-align: baseline;
}

.source-inventory__skip {
  margin-left: auto;
}
</style>
