<template>
  <!-- What a repository branch runs next to what its pipelines found available:
       "1.25.0 → 1.27.3" when a pipeline is behind, "1.27.3 up to date" otherwise. -->
  <span class="inventory-versions">
    <template v-if="row.in_use?.length">
      <span v-for="pkg in row.in_use" :key="pkg.id" class="inventory-versions__item">
        <VersionValue :pkg="pkg" />
        <span v-if="counts" class="inventory-versions__count" :title="countTitle(pkg)">×{{ pkg.repository_count }}</span>
      </span>
    </template>

    <template v-if="row.outdated">
      <v-icon size="small" class="inventory-versions__arrow" aria-label="update available:">mdi-arrow-right</v-icon>
      <VersionValue v-for="pkg in row.available" :key="pkg.id" :pkg="pkg" class="inventory-versions__target" />
      <span v-if="counts && row.available?.length > 1" class="text-body-small text-medium-emphasis">depending on the pipeline</span>
    </template>

    <span v-else-if="isCurrent" class="text-body-small text-medium-emphasis">up to date</span>

    <!-- Read as the column reads, in use then available, when no target found a version
         here or the pipelines disagree. -->
    <template v-else-if="row.available?.length">
      <span v-if="!row.in_use?.length" class="text-body-small text-medium-emphasis">none in use</span>
      <v-icon size="small" class="text-medium-emphasis" aria-label="available:">mdi-arrow-right</v-icon>
      <VersionValue v-for="pkg in row.available" :key="pkg.id" :pkg="pkg" />
    </template>
  </span>
</template>

<script setup>
import { computed } from 'vue'
import VersionValue from '@/components/inventory/VersionValue.vue'

const props = defineProps({
  // row is a package in an scm, as POST /inventory/scms/search returns it, or a package
  // summary, as POST /inventory/purls/search returns it.
  row: { type: Object, required: true },
  // counts shows how many repositories run each version, for a package summary.
  counts: { type: Boolean, default: false },
})

function countTitle(pkg) {
  const count = pkg.repository_count || 0
  return `In use in ${count} ${count === 1 ? 'repository' : 'repositories'}`
}

// isCurrent is true when every version in use is one found available.
const isCurrent = computed(() => {
  const inUse = props.row.in_use || []
  const available = new Set((props.row.available || []).map((pkg) => pkg.id))
  return inUse.length > 0 && available.size > 0 && inUse.every((pkg) => available.has(pkg.id))
})
</script>

<style scoped>
.inventory-versions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
}

.inventory-versions__item {
  display: inline-flex;
  align-items: baseline;
  gap: 2px;
}

.inventory-versions__count {
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}

.inventory-versions__arrow {
  color: rgb(var(--v-theme-primary));
}

/* The version to move to carries the row. */
.inventory-versions__target :deep(.text-mono) {
  font-weight: 600;
}
</style>
