<template>
  <!-- A package in one repository branch, opened: each version found there with its
       ignore control, then each pipeline with what it found in use and available. -->
  <div class="scm-detail">
    <section aria-label="Versions">
      <ul class="scm-detail__versions">
        <li v-for="version in versions" :key="version.pkg.id" class="scm-detail__version">
          <VersionValue :pkg="version.pkg" :max-length="40" />
          <span class="scm-detail__roles">
            <v-chip
              v-for="role in version.roles"
              :key="role"
              size="small"
              variant="outlined"
              :title="roleSubtitle(role)"
            >{{ roleTitle(role) }}</v-chip>
          </span>
          <span class="scm-detail__actions">
            <SkipControl :pkg="version.pkg" @updated="$emit('updated', $event)" />
            <v-btn
              variant="text"
              size="small"
              :to="reportsLink({ purl: row.purl, version: version.pkg.version, scmid: row.scm?.ID || NO_REPOSITORY })"
              :aria-label="`Reports handling ${version.pkg.version} here`"
            >Reports</v-btn>
          </span>
        </li>
      </ul>
    </section>

    <section class="scm-detail__pipelines" aria-label="Pipelines">
      <h4 class="text-title-small mb-1">Pipelines</h4>
      <v-progress-linear v-if="pipelines === null && !loadError" indeterminate height="2" aria-label="Loading pipelines"></v-progress-linear>
      <LoadError
        v-else-if="loadError"
        compact
        title="Pipelines could not be loaded"
        :message="loadError"
        @retry="load"
      />
      <p v-else-if="pipelines.length === 0" class="text-body-medium text-medium-emphasis mb-0">
        No pipeline reported this package here in this period.
      </p>
      <ul v-else class="scm-detail__pipeline-list">
        <li v-for="pipeline in pipelines" :key="pipeline.id">
          <router-link :to="`/pipeline/reports/${pipeline.reportId}`">{{ pipeline.name || 'Unnamed pipeline' }}</router-link>
          <span class="scm-detail__pair text-body-small">
            <span class="text-mono">{{ pipeline.inUse.map((v) => shortenValue(v)).join(', ') || '—' }}</span>
            <v-icon size="x-small" aria-label="then available" class="mx-1">mdi-arrow-right</v-icon>
            <span class="text-mono">{{ pipeline.available.map((v) => shortenValue(v)).join(', ') || '—' }}</span>
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import LoadError from '@/components/LoadError.vue'
import SkipControl from '@/components/inventory/SkipControl.vue'
import VersionValue from '@/components/inventory/VersionValue.vue'
import { apiFetch, describeLoadError } from '@/composables/api'
import { INVENTORY_ROLES, reportsLink, shortenValue } from '@/composables/inventory'
import { NO_REPOSITORY } from '@/composables/scm'

const props = defineProps({
  // row is a package in an scm, as POST /inventory/scms/search returns it.
  row: { type: Object, required: true },
  // filter is the inventory filter: its time range and pipeline scope the pipelines read.
  filter: { type: Object, default: () => ({}) },
})

defineEmits(['updated'])

const pipelines = ref(null)
const loadError = ref(null)

function roleTitle(role) {
  return INVENTORY_ROLES.find((option) => option.value === role)?.title || role
}

function roleSubtitle(role) {
  return INVENTORY_ROLES.find((option) => option.value === role)?.subtitle || ''
}

// versions lists each version once, in use first, with every role it has here.
const versions = computed(() => {
  const byId = new Map()
  for (const [role, list] of [['in_use', props.row.in_use], ['available', props.row.available]]) {
    for (const pkg of list || []) {
      const entry = byId.get(pkg.id) || { pkg, roles: [] }
      entry.roles.push(role)
      byId.set(pkg.id, entry)
    }
  }
  return [...byId.values()]
})

// groupByPipeline lists each pipeline once, with the versions it found in use and
// available in this scm.
function groupByPipeline(usages) {
  const byPipeline = new Map()
  for (const usage of usages) {
    const pipeline = byPipeline.get(usage.pipeline_id) || {
      id: usage.pipeline_id,
      name: usage.pipeline_name,
      reportId: usage.last_report_id,
      inUse: [],
      available: [],
    }
    const list = usage.role === 'in_use' ? pipeline.inUse : pipeline.available
    if (!list.includes(usage.version)) {
      list.push(usage.version)
    }
    byPipeline.set(usage.pipeline_id, pipeline)
  }
  return [...byPipeline.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
}

async function load() {
  loadError.value = null
  pipelines.value = null

  const body = { purl: props.row.purl }
  if (props.row.scm?.ID) {
    body.scmid = props.row.scm.ID
  }
  if (props.filter?.startTime && props.filter.endTime) {
    body.start_time = props.filter.startTime
    body.end_time = props.filter.endTime
  }
  if (props.filter?.pipelineId) {
    body.pipeline_id = props.filter.pipelineId
  }

  try {
    const data = await apiFetch('/inventory/usages/search', { method: 'POST', body })
    // The API has no filter for the pipelines running without scm: keep them here.
    const usages = (data?.usages || []).filter((usage) => (props.row.scm ? true : !usage.scm))
    pipelines.value = groupByPipeline(usages)
  } catch (error) {
    loadError.value = describeLoadError(error, 'the pipelines')
  }
}

onMounted(load)
watch(() => [props.row.purl, props.row.scm?.ID], load)
</script>

<style scoped>
.scm-detail {
  display: grid;
  gap: 16px;
  padding: 12px 0;
}

.scm-detail__versions,
.scm-detail__pipeline-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.scm-detail__version {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
  padding: 4px 0;
}

.scm-detail__version + .scm-detail__version {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.scm-detail__roles {
  display: inline-flex;
  gap: 4px;
}

.scm-detail__actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.scm-detail__pipeline-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 12px;
  padding: 2px 0;
}

.scm-detail__pipeline-list a {
  color: inherit;
  overflow-wrap: anywhere;
}

.scm-detail__pair {
  display: inline-flex;
  align-items: center;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
</style>
