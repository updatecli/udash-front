<template>
  <v-container class="page-shell">
    <v-progress-linear
      v-if="isLoading"
      indeterminate
      color="primary"
      height="2"
      class="page-progress"
      aria-label="Loading"
    ></v-progress-linear>
    <PageTitle
      title="Inventory"
      icon="mdi-package-variant-closed"
      tooltip="The packages Updatecli pipelines handle in each repository branch, by package URL (purl): the version targets found in use there, next to the version sources found available."
    />
    <v-row>
      <v-col cols="12">
        <InventoryFilter
          ref="inventoryFilter"
          @update-filter="updateFilter"
          @loaded="setFilterLoaded"
          @invalid="setFilterInvalid"
        />
      </v-col>
    </v-row>
    <v-row>
      <v-col cols="12">
        <!-- Shortcuts over the filter. "Update available" lists the repositories behind,
             "Ignored, still in use" a version someone ruled out that a repository runs. -->
        <v-btn-toggle
          :model-value="activeView"
          density="comfortable"
          variant="outlined"
          divided
          selected-class="v-btn--active bg-primary"
          class="inventory-views mb-4"
          aria-label="Inventory view"
          @update:model-value="setView"
        >
          <v-btn value="all">All</v-btn>
          <v-btn value="outdated" prepend-icon="mdi-arrow-up-bold-circle-outline">Update available</v-btn>
          <v-btn value="attention" prepend-icon="mdi-eye-off-outline">Ignored, still in use</v-btn>
        </v-btn-toggle>

        <p v-if="isFilterInvalid" class="text-body-medium text-medium-emphasis filter-invalid">
          This link holds a filter value the API cannot search. Correct the field marked above, then apply the filter.
        </p>
        <InventoryPackages
          v-if="isFilterLoaded"
          :filter="filter"
          @loaded="setPackagesLoaded"
          @select-package="selectPackage"
          @select-type="selectType"
        />
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import PageTitle from '@/components/PageTitle.vue'
import InventoryFilter from '@/components/inventory/InventoryFilter.vue'
import InventoryPackages from '@/components/inventory/InventoryPackages.vue'

const inventoryFilter = ref(null)
const filter = ref({})
const isFilterLoaded = ref(false)
const isFilterInvalid = ref(false)
const isLoading = ref(true)
let loadingTimer = null

function updateFilter(newFilter) {
  filter.value = newFilter
}

function setFilterLoaded(loaded) {
  isFilterLoaded.value = loaded
  if (loaded) {
    isFilterInvalid.value = false
  }
}

// A link restored a value the API would refuse: nothing searches until it is corrected.
function setFilterInvalid() {
  isFilterInvalid.value = true
  isLoading.value = false
}

function setPackagesLoaded(loaded) {
  isLoading.value = !loaded
}

// activeView names the shortcut the filter matches, or none when it was set by hand.
const activeView = computed(() => {
  const { role, skipped, outdated } = filter.value
  if (role === 'in_use' && skipped === 'skipped' && !outdated) {
    return 'attention'
  }
  if (outdated === 'outdated' && !role && !skipped) {
    return 'outdated'
  }
  if (!role && !skipped && !outdated) {
    return 'all'
  }
  return null
})

function setView(view) {
  if (view) {
    inventoryFilter.value?.setView(view)
  }
}

// Selecting a package in the table narrows the filter to it, so every repository
// handling the package shows, one under the other.
function selectPackage(purl) {
  inventoryFilter.value?.setPackage(purl)
}

// Selecting a package type in the table narrows the filter to that ecosystem.
function selectType(type) {
  inventoryFilter.value?.setType(type)
}

// The bar never spins forever on a request that does not come back.
watch(isLoading, (loading) => {
  clearTimeout(loadingTimer)
  if (loading) {
    loadingTimer = setTimeout(() => {
      isLoading.value = false
    }, 10000)
  }
})

onBeforeUnmount(() => clearTimeout(loadingTimer))
</script>

<style scoped>
.filter-invalid {
  padding: 32px 16px;
  text-align: center;
}

.inventory-views {
  flex-wrap: wrap;
  height: auto;
}
</style>
