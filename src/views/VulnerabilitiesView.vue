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
      title="Vulnerabilities"
      icon="mdi-shield-bug-outline"
      tooltip="The advisories, such as CVEs, that vulnerability databases like osv.dev report against the package versions of the inventory, the most severe first."
    />
    <v-row>
      <v-col cols="12">
        <VulnerabilityFilter
          ref="vulnerabilityFilter"
          @update-filter="updateFilter"
          @loaded="setFilterLoaded"
          @invalid="setFilterInvalid"
        />
      </v-col>
    </v-row>
    <v-row>
      <v-col cols="12">
        <p v-if="isFilterInvalid" class="text-body-medium text-medium-emphasis filter-invalid">
          This link holds a filter value the API cannot search. Correct the field marked above, then apply the filter.
        </p>
        <VulnerabilityList
          v-if="isFilterLoaded"
          :filter="filter"
          @loaded="setListLoaded"
          @select-package="selectPackage"
        />
      </v-col>
    </v-row>
  </v-container>
</template>

<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import PageTitle from '@/components/PageTitle.vue'
import VulnerabilityFilter from '@/components/vulnerability/VulnerabilityFilter.vue'
import VulnerabilityList from '@/components/vulnerability/VulnerabilityList.vue'

const vulnerabilityFilter = ref(null)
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

function setListLoaded(loaded) {
  isLoading.value = !loaded
}

// Selecting an affected package narrows the search to it: what else affects it.
function selectPackage(purl) {
  vulnerabilityFilter.value?.setPackage(purl)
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
</style>
