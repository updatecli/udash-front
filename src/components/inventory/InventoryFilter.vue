<template>
  <!-- No horizontal padding below sm: the view already mounts this inside its own
       container and column. -->
  <v-container class="inventory-filter py-4 px-0 px-sm-6" fluid>
    <v-form ref="form" @submit.prevent="applyFilter">
      <LoadError
        v-if="scmLoadError"
        class="mb-4"
        compact
        title="Git repositories could not be loaded"
        :message="scmLoadError"
        @retry="loadSCMs"
      />

      <v-row>
        <!-- An ecosystem is a purl type. A package URL already names one, so the picker
             steps aside once a package is set, as Version waits for one. Part of a name
             combines with the ecosystems instead, as nginx among docker images. -->
        <v-col cols="12" md="3">
          <v-select
            v-model="types"
            variant="outlined"
            label="Ecosystem"
            :items="typeItems"
            item-title="title"
            item-value="value"
            :item-props="true"
            prepend-inner-icon="mdi-shape-outline"
            :disabled="packageIsPurl"
            :hint="packageIsPurl ? 'Set by the package URL' : 'Leave empty for every ecosystem'"
            :persistent-hint="!compact"
            multiple
            chips
            closable-chips
            clearable
          ></v-select>
        </v-col>
        <v-col cols="12" md="6">
          <!-- One field for both: part of a name searches, a package URL picks one
               package. Readers paste a purl or select one below; few type it. -->
          <v-text-field
            v-model="packageQuery"
            variant="outlined"
            label="Package"
            placeholder="nginx, or pkg:docker/library/nginx"
            prepend-inner-icon="mdi-package-variant-closed"
            :rules="[validPackage]"
            :hint="packageIsPurl ? 'Only this package, without version' : 'Part of a name, or a package URL for one package. Select a package below to fill it in.'"
            :persistent-hint="!compact"
            clearable
            spellcheck="false"
            autocomplete="off"
            class="text-mono-input"
          ></v-text-field>
        </v-col>
        <v-col cols="12" md="3">
          <v-text-field
            v-model="version"
            variant="outlined"
            label="Version"
            prepend-inner-icon="mdi-tag-outline"
            :rules="[validVersion]"
            :disabled="!packageIsPurl"
            :hint="packageIsPurl ? 'Empty for all versions' : 'Needs a package URL'"
            :persistent-hint="!compact"
            clearable
            spellcheck="false"
            autocomplete="off"
          ></v-text-field>
        </v-col>
      </v-row>

      <v-expansion-panels v-model="expandedPanels" class="mt-4" elevation="0" multiple>
        <v-expansion-panel>
          <v-expansion-panel-title>
            <div class="d-flex flex-wrap align-center ga-2">
              <span class="d-flex align-center">
                <v-icon class="mr-2" aria-hidden="true">mdi-filter-outline</v-icon>
                Advanced filter
              </span>
              <span class="text-body-small text-medium-emphasis">{{ filterSummary }}</span>
            </div>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <!-- Where packages are used: repositories, narrowed to some branches or not. -->
            <RepositoryBranchesFilter
              v-model:repositories="repositories"
              v-model:branches="branches"
              :scms="scms"
              :resolved="scmsLoaded || !!scmLoadError"
              with-no-repository
            />
            <v-row>
              <v-col cols="12" md="4">
                <v-select
                  v-model="outdated"
                  variant="outlined"
                  label="Versions"
                  :items="OUTDATED_OPTIONS"
                  item-value="value"
                  prepend-inner-icon="mdi-arrow-up-bold-circle-outline"
                  hint="Leave empty for both"
                  persistent-hint
                  clearable
                ></v-select>
              </v-col>
              <v-col cols="12" md="4">
                <v-select
                  v-model="role"
                  variant="outlined"
                  label="Found as"
                  :items="INVENTORY_ROLES"
                  :item-props="true"
                  item-value="value"
                  prepend-inner-icon="mdi-swap-horizontal"
                  hint="Leave empty for both"
                  persistent-hint
                  clearable
                ></v-select>
              </v-col>
              <v-col cols="12" md="4">
                <v-select
                  v-model="skipped"
                  variant="outlined"
                  label="Ignored"
                  :items="SKIPPED_OPTIONS"
                  item-value="value"
                  prepend-inner-icon="mdi-eye-off-outline"
                  hint="Leave empty for both"
                  persistent-hint
                  clearable
                ></v-select>
              </v-col>
            </v-row>
            <DateRangeSlider v-model="dateRange" />
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>

      <div class="d-flex justify-center ga-4 py-4">
        <v-btn type="submit">Apply filter</v-btn>
        <v-btn v-if="hasActiveFilter" variant="text" @click="reset">Clear filter</v-btn>
      </div>
    </v-form>
  </v-container>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import DateRangeSlider from '@/components/DateRangeSlider.vue'
import LoadError from '@/components/LoadError.vue'
import { apiFetch, describeLoadError } from '@/composables/api'
import { dateRangeWindow, daysToStep, describeDateRange, getMaxDateStep, sanitizeDateRange } from '@/composables/date'
import { decodeFilterState, encodeFilterState } from '@/composables/filter'
import { INVENTORY_ROLES, INVENTORY_ROLE_VALUES, OUTDATED_OPTIONS, OUTDATED_VALUES, SKIPPED_OPTIONS, SKIPPED_VALUES, isPurl, sanitizeTypes, validatePackageQuery, validateVersion } from '@/composables/inventory'
import RepositoryBranchesFilter from '@/components/scm/RepositoryBranchesFilter.vue'
import { isOverScmLimits, sanitizeBranches, sanitizeRepositories, scmSelection } from '@/composables/scm'

// A week rather than the dashboard's day. Pipelines running weekly would otherwise drop
// their packages out of the default view for six days out of seven.
const defaultDateRange = () => [0, Math.min(daysToStep(7), getMaxDateStep())]

// loaded(true) follows the first filter applied; invalid tells the filter a link restored
// cannot search, so its host shows why instead of every package.
const emit = defineEmits(['update-filter', 'loaded', 'invalid'])

const route = useRoute()
const router = useRouter()

// On a phone the hints show while a field has focus: always shown, they stacked a
// screen of text above the first row.
const { xs: compact } = useDisplay()

const form = ref(null)
const dateRange = ref(defaultDateRange())
// packageQuery holds part of a name, or a package URL: isPurl tells which.
const packageQuery = ref('')
const packageIsPurl = computed(() => isPurl(packageQuery.value))
const types = ref([])
const inventoryTypes = ref([])

// typeItems lists the ecosystems the inventory holds, with how many packages each, and
// keeps a selected one the list does not know, such as from an older link.
const typeItems = computed(() => {
  const items = inventoryTypes.value.map((t) => ({
    value: t.type,
    title: t.type,
    subtitle: t.package_count === 1 ? '1 package' : `${t.package_count.toLocaleString()} packages`,
  }))
  for (const type of types.value) {
    if (!items.some((item) => item.value === type)) {
      items.push({ value: type, title: type, subtitle: 'Not in the inventory' })
    }
  }
  return items
})
const version = ref('')
const repositories = ref([])
// branches narrows its repository to them: { id, repository }, the scm id and its url.
const branches = ref([])
const role = ref(null)
const skipped = ref(null)
const outdated = ref(null)
const expandedPanels = ref([])

const scms = ref([])
const scmLoadError = ref(null)

// scmsLoaded tells the scm list arrived: until then a restored repository it does not hold
// is not yet unknown.
const scmsLoaded = ref(false)

const filterSummary = computed(() => {
  const parts = [describeDateRange(dateRange.value)]
  // The panel is closed by default: a repository filter in use must still show here.
  if (repositories.value.length) {
    parts.push(repositories.value.length === 1 ? '1 repository' : `${repositories.value.length} repositories`)
  }
  if (branches.value.length) {
    parts.push(branches.value.length === 1 ? '1 branch' : `${branches.value.length} branches`)
  }
  const roleOption = INVENTORY_ROLES.find((option) => option.value === role.value)
  if (roleOption) {
    parts.push(roleOption.title)
  }
  const skippedOption = SKIPPED_OPTIONS.find((option) => option.value === skipped.value)
  if (skippedOption) {
    parts.push(skippedOption.title)
  }
  const outdatedOption = OUTDATED_OPTIONS.find((option) => option.value === outdated.value)
  if (outdatedOption) {
    parts.push(outdatedOption.title)
  }
  return parts.join(' · ')
})

// A date range of its own is a filter too: only the default one is not.
const isDefaultDateRange = computed(() => dateRange.value.join() === defaultDateRange().join())

const hasActiveFilter = computed(() => !!(text(packageQuery.value) || types.value.length || repositories.value.length || role.value || skipped.value || outdated.value || !isDefaultDateRange.value))

const validPackage = validatePackageQuery

// A version only searches with a package URL: without one, it is not sent.
function validVersion(value) {
  return !packageIsPurl.value || validateVersion(value)
}

function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

// restore applies a shared state, keeping only values the API understands.
function restore(state) {
  if (!state || typeof state !== 'object') {
    return false
  }

  dateRange.value = sanitizeDateRange(state.dateRange, getMaxDateStep()) || dateRange.value
  packageQuery.value = text(state.purl) || text(state.name)
  types.value = sanitizeTypes(state.types)
  version.value = text(state.version)
  repositories.value = sanitizeRepositories(state.repositories)
  branches.value = sanitizeBranches(state.branches)
  role.value = INVENTORY_ROLE_VALUES.includes(state.role) ? state.role : null
  skipped.value = SKIPPED_VALUES.includes(state.skipped) ? state.skipped : null
  outdated.value = OUTDATED_VALUES.includes(state.outdated) ? state.outdated : null
  return true
}

// loadInitialState reads, in order: the plain purl, version and repository parameters,
// repository repeated for several, that other pages link with, then the encoded filter
// of a shared link. Without either, the filter starts from its defaults: nothing is
// saved in the browser.
function loadInitialState() {
  const query = route.query

  // A link asks where a package is used, not what changed this week: it looks across
  // the whole history, so a package of a monthly pipeline is not left out.
  if (query.purl || query.version || query.repository) {
    restore({ purl: query.purl, version: query.version, repositories: query.repository, dateRange: [0, getMaxDateStep()] })
    return
  }

  restore(decodeFilterState(query.filter))
}

function currentState() {
  return {
    dateRange: dateRange.value,
    purl: packageIsPurl.value ? text(packageQuery.value) : '',
    name: packageIsPurl.value ? '' : text(packageQuery.value),
    types: [...types.value],
    version: packageIsPurl.value ? text(version.value) : '',
    repositories: [...repositories.value],
    branches: branches.value.map((branch) => ({ ...branch })),
    role: role.value,
    skipped: skipped.value,
    outdated: outdated.value,
  }
}

// applyFilter searches with the fields, and returns false, searching nothing, when one of
// them is invalid.
function applyFilter() {
  if (validPackage(packageQuery.value) !== true || validVersion(version.value) !== true || isOverScmLimits(repositories.value, branches.value)) {
    return false
  }

  const state = currentState()
  const range = dateRangeWindow(state.dateRange)
  const selection = scmSelection(state.repositories, state.branches, { withNoRepository: true })

  // The plain parameters are replaced by the encoded filter, so the URL keeps one source
  // of truth once the reader changes anything.
  const query = { ...route.query, filter: encodeFilterState(state) }
  delete query.purl
  delete query.version
  delete query.repository
  router.replace({ query }).catch(() => {})

  emit('update-filter', {
    startTime: range.start,
    endTime: range.end,
    purl: state.purl,
    name: state.name,
    types: state.purl ? [] : state.types,
    version: state.purl ? state.version : '',
    repositories: selection.repositories,
    scmids: selection.scmids,
    role: state.role || '',
    skipped: state.skipped || '',
    outdated: state.outdated || '',
  })
  emit('loaded', true)
  return true
}

function reset() {
  packageQuery.value = ''
  types.value = []
  version.value = ''
  repositories.value = []
  branches.value = []
  role.value = null
  skipped.value = null
  outdated.value = null
  dateRange.value = defaultDateRange()
  applyFilter()
}

// setPackage narrows the filter to a package, or a version of it, as when a reader
// selects one in the table.
function setPackage(newPurl, newVersion = '') {
  packageQuery.value = newPurl || ''
  version.value = newVersion || ''
  applyFilter()
}

// setType narrows the filter to one ecosystem, as when a reader selects a package type
// in the table. A package URL would name another, so it goes.
function setType(type) {
  types.value = sanitizeTypes([type])
  // A name still narrows within the ecosystem; a package URL would name another.
  if (packageIsPurl.value) {
    packageQuery.value = ''
  }
  version.value = ''
  applyFilter()
}

// loadTypes lists the ecosystems the inventory holds. It only feeds the picker: a type
// restored from a link still filters when the list fails to load.
async function loadTypes() {
  try {
    const data = await apiFetch('/inventory/types')
    inventoryTypes.value = data?.types || []
  } catch (error) {
    console.error('Error fetching the inventory types:', error)
  }
}

async function loadSCMs() {
  scmLoadError.value = null
  try {
    const data = await apiFetch('/pipeline/scms')
    scms.value = data?.scms || []
    scmsLoaded.value = true
  } catch (error) {
    console.error('Error fetching SCM data:', error)
    scmLoadError.value = describeLoadError(error, 'the Git repositories')
  }
}

// VIEWS are the shortcuts a host offers above the table. "outdated" keeps the
// repositories behind what their pipelines found, "attention" the versions someone
// ignored that a repository still uses.
const VIEWS = {
  all: { role: null, skipped: null, outdated: null },
  outdated: { role: null, skipped: null, outdated: 'outdated' },
  attention: { role: 'in_use', skipped: 'skipped', outdated: null },
}

function setView(name) {
  const view = VIEWS[name]
  if (!view) {
    return
  }
  role.value = view.role
  skipped.value = view.skipped
  outdated.value = view.outdated
  applyFilter()
}

defineExpose({ setPackage, setType, setView })

onMounted(() => {
  emit('loaded', false)
  loadInitialState()
  if (repositories.value.length || role.value || skipped.value || outdated.value) {
    expandedPanels.value = [0]
  }
  // A link holding a value the API would refuse searches nothing: the fields show what
  // is wrong, rather than every package under a filter that seems to apply.
  if (!applyFilter()) {
    form.value?.validate()
    emit('invalid')
  }
  // The repository and type lists only feed the pickers: the inventory loads without them.
  loadSCMs()
  loadTypes()
})
</script>

<style scoped>
.text-mono-input :deep(input) {
  font-family: var(--udash-font-mono);
}

/* Vuetify draws the hints at medium emphasis, 4.2:1 on the page background, and with a
   1.0 line height that collides once a hint wraps on a narrow screen. */
.inventory-filter :deep(.v-messages) {
  opacity: 0.8;
}

.inventory-filter :deep(.v-messages__message) {
  line-height: 1.35;
}

/* A disabled field keeps its hint readable: the hint says what enables it. */
.inventory-filter :deep(.v-input--disabled .v-input__details) {
  opacity: 1;
}
</style>
