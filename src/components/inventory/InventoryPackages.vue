<template>
  <div class="inventory-packages">
    <LoadError
      v-if="loadError"
      title="The inventory could not be loaded"
      :message="loadError"
      :retrying="isFetching"
      @retry="load"
    />

    <template v-else>
      <div class="inventory-count">
        <p class="text-body-small text-medium-emphasis mb-0" aria-live="polite">
          <template v-if="hasLoaded">{{ countLabel }}</template>
        </p>
        <v-btn
          v-if="groups.length > 1"
          variant="text"
          size="small"
          :prepend-icon="allExpanded ? 'mdi-chevron-up' : 'mdi-chevron-down'"
          @click="toggleAll"
        >{{ allExpanded ? 'Collapse all' : 'Expand all' }}</v-btn>
      </div>

      <div class="inventory-table-wrap">
        <v-progress-linear
          :active="isFetching"
          indeterminate
          height="2"
          class="inventory-table__progress"
          aria-label="Loading the inventory"
        ></v-progress-linear>

        <div v-if="hasLoaded && groups.length === 0" class="inventory-empty">
          <v-icon size="64" class="text-medium-emphasis" aria-hidden="true">mdi-package-variant-closed</v-icon>
          <h3 class="text-title-large mt-4 mb-2">No package matches this filter</h3>
          <p class="text-body-medium text-medium-emphasis mb-0">{{ emptyHint }}</p>
        </div>

        <!-- One row group per package: its summary, then its repositories. A table, so the
             columns line up across packages and a screen reader reads each repository row
             under its package. -->
        <table v-else-if="groups.length > 0" class="inventory-table">
          <thead>
            <tr>
              <th class="cell--toggle"><span class="sr-only">Show or hide</span></th>
              <th class="cell--main">Package and repository</th>
              <th class="cell--versions">In use → available</th>
              <th class="cell--found">Last found</th>
              <th v-if="hasVulnerabilityStatus" class="cell--advisories">Advisories</th>
              <th class="cell--actions"><span class="sr-only">Links</span></th>
            </tr>
          </thead>

          <tbody v-for="group in groups" :key="group.purl" class="package-group">
            <tr class="package-row">
              <td class="cell--toggle">
                <v-btn
                  :icon="isCollapsed(group) ? 'mdi-chevron-right' : 'mdi-chevron-down'"
                  variant="text"
                  size="small"
                  :aria-expanded="String(!isCollapsed(group))"
                  :aria-label="`${isCollapsed(group) ? 'Show' : 'Hide'} the repositories of ${packageName(group)}`"
                  @click="toggleCollapsed(group)"
                ></v-btn>
              </td>
              <th scope="rowgroup" class="cell--main">
                <div class="package-cell">
                  <div class="package-cell__text">
                    <!-- The ecosystem leads, as on the vulnerabilities page, so a package
                         reads the same on both. -->
                    <span class="package-cell__title">
                      <v-chip
                        size="small"
                        variant="tonal"
                        label
                        class="package-cell__type"
                        :title="`Show only the ${parsePurl(group.purl)?.type} ecosystem`"
                        :disabled="!parsePurl(group.purl)"
                        @click="$emit('select-type', parsePurl(group.purl)?.type)"
                      >{{ parsePurl(group.purl)?.type || '?' }}</v-chip>
                      <!-- A button, not a link: it narrows this page rather than going
                           somewhere. It still looks like a link, since that is what it does. -->
                      <button
                        type="button"
                        class="package-cell__name"
                        :title="`Show only ${group.purl}`"
                        @click="$emit('select-package', group.purl)"
                      >{{ packageName(group) }}</button>
                    </span>
                    <span
                      v-if="parsePurl(group.purl)?.qualifiers"
                      class="inventory-qualifiers text-body-small text-medium-emphasis"
                    >{{ parsePurl(group.purl).qualifiers }}</span>
                    <span class="package-cell__summary text-body-small">
                      {{ repositoriesLabel(group.scm_count) }}<template v-if="group.outdated_count > 0"> · <strong>{{ group.outdated_count.toLocaleString() }} behind</strong></template>
                    </span>
                  </div>
                </div>
              </th>
              <td class="cell--versions">
                <InventoryVersions :row="summaryRow(group)" counts />
              </td>
              <td class="cell--found">
                <span :title="formatAbsoluteDate(group.last_pipeline_report_at)">{{ toRelativeTime(group.last_pipeline_report_at, now) }}</span>
              </td>
              <td v-if="hasVulnerabilityStatus" class="cell--advisories">
                <VulnerabilityStatus v-bind="statusVersions(group)" :purl="group.purl" />
              </td>
              <td class="cell--actions">
                <v-btn
                  variant="text"
                  size="small"
                  :to="reportsLink({ purl: group.purl })"
                  :aria-label="`Reports of the pipelines handling ${group.purl}`"
                >Reports</v-btn>
              </td>
            </tr>

            <template v-if="!isCollapsed(group)">
              <template v-for="item in group.scm_packages" :key="rowKey(item)">
                <tr class="repository-row" :class="{ 'repository-row--open': isOpen(item) }">
                  <!-- The package's column stays empty: a repository's own toggle sits in
                       its indent, so it reads as part of the package, not beside it. -->
                  <td class="cell--toggle" aria-hidden="true"></td>
                  <td class="cell--main">
                    <div class="repository-cell">
                    <v-btn
                      :icon="isOpen(item) ? 'mdi-chevron-down' : 'mdi-chevron-right'"
                      variant="text"
                      size="x-small"
                      density="comfortable"
                      class="repository-cell__toggle"
                      :aria-expanded="String(isOpen(item))"
                      :aria-label="`${isOpen(item) ? 'Hide' : 'Show'} the versions and pipelines in ${repositoryLabel(item)}`"
                      @click="toggleOpen(item)"
                    ></v-btn>
                    <span v-if="item.scm" class="repository-cell__text">
                      <v-icon size="x-small" class="text-medium-emphasis" aria-hidden="true">mdi-git</v-icon>
                      <!-- A narrow screen breaks the URL after a slash, not inside a name. -->
                      <span class="repository-cell__url"><template v-for="(part, index) in urlParts(item.scm.URL)" :key="index">{{ part }}<wbr></template></span>
                      <span class="repository-cell__branch text-body-small text-medium-emphasis">
                        <v-icon size="x-small" aria-hidden="true">mdi-source-branch</v-icon>{{ item.scm.Branch }}
                      </span>
                    </span>
                    <span v-else class="text-medium-emphasis">
                      <v-icon size="x-small" aria-hidden="true">mdi-cloud-outline</v-icon>
                      No repository
                    </span>
                    </div>
                  </td>
                  <td class="cell--versions">
                    <InventoryVersions :row="item" />
                  </td>
                  <td class="cell--found">
                    <span :title="formatAbsoluteDate(item.last_pipeline_report_at)">{{ toRelativeTime(item.last_pipeline_report_at, now) }}</span>
                  </td>
                  <td v-if="hasVulnerabilityStatus" class="cell--advisories">
                    <VulnerabilityStatus v-bind="statusVersions(item)" :purl="item.purl" />
                  </td>
                  <td class="cell--actions">
                    <v-btn
                      v-if="item.scm"
                      variant="text"
                      size="small"
                      :to="reportsLink({ purl: item.purl, scmid: item.scm.ID })"
                      :aria-label="`Reports of the pipelines handling ${item.purl} in ${repositoryLabel(item)}`"
                    >Reports</v-btn>
                  </td>
                </tr>
                <tr v-if="isOpen(item)" class="detail-row">
                  <td :colspan="columnCount">
                    <InventorySCMDetail :row="item" :filter="filter" @updated="replace" />
                  </td>
                </tr>
              </template>

              <tr v-if="group.scm_packages.length < group.scm_count || group.moreError" class="more-row">
                <td :colspan="columnCount">
                  <v-btn
                    variant="text"
                    size="small"
                    prepend-icon="mdi-chevron-down"
                    :loading="group.loadingMore"
                    @click="loadMore(group)"
                  >{{ moreLabel(group) }}</v-btn>
                  <span v-if="group.moreError" class="text-body-small text-error ml-2" role="alert">{{ group.moreError }}</span>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>

      <div v-if="total > 0" class="inventory-pager">
        <v-select
          v-model="itemsPerPage"
          :items="[10, 25, 50, 100]"
          label="Packages per page"
          variant="outlined"
          density="compact"
          hide-details
          class="inventory-pager__size"
          @update:model-value="changePageSize"
        ></v-select>
        <v-pagination
          v-if="pageCount > 1"
          v-model="page"
          :length="pageCount"
          :total-visible="isCompact ? 3 : 7"
          density="compact"
          @update:model-value="load()"
        ></v-pagination>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useDisplay } from 'vuetify'
import LoadError from '@/components/LoadError.vue'
import InventorySCMDetail from '@/components/inventory/InventorySCMDetail.vue'
import InventoryVersions from '@/components/inventory/InventoryVersions.vue'
import VulnerabilityStatus from '@/components/vulnerability/VulnerabilityStatus.vue'
import { apiFetch, describeLoadError } from '@/composables/api'
import { formatAbsoluteDate, toRelativeTime } from '@/composables/date'
import { inventoryRequestBody, parsePurl, reportsLink } from '@/composables/inventory'
import { markUpdated, useLiveRefresh, useNow } from '@/composables/live'
import { displayRepositoryURL } from '@/composables/url'

// InventoryPackages lists the packages matching a filter, a page of packages at a time,
// each with a summary of its repositories and its first repositories under it. The API
// orders the packages by name, then by type, and the repositories by URL.
const props = defineProps({
  // filter is what InventoryFilter emits.
  filter: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['loaded', 'select-package', 'select-type'])

// SCM_LIMIT is how many repositories a package shows before "Show all"; MORE_LIMIT is
// how many each "Show all" request reads.
const SCM_LIMIT = 5
const MORE_LIMIT = 100

const { smAndDown } = useDisplay()
const isCompact = computed(() => smAndDown.value)

const now = useNow()
const groups = ref([])
const total = ref(0)
const page = ref(1)
const itemsPerPage = ref(25)
// expanded lists the packages showing their repositories. Packages start collapsed, to
// one line each, so the page reads as a list of packages.
const expanded = ref(new Set())
const open = ref(new Set())
const isFetching = ref(false)
const hasLoaded = ref(false)
const loadError = ref(null)

// morePages remembers, per package, how many pages of repositories "Show all" read, so
// a refresh reads them again.
const morePages = new Map()

const pageCount = computed(() => Math.ceil(total.value / itemsPerPage.value))

const countLabel = computed(() => (total.value === 1 ? '1 package' : `${total.value.toLocaleString()} packages`))

const emptyHint = computed(() => {
  if (props.filter?.purl) {
    return 'No repository reported this package in this period. Widen the date range or clear the filter.'
  }
  if (props.filter?.name) {
    return `No package name contains “${props.filter.name}” in this period. Try a shorter part of the name, or widen the date range.`
  }
  return 'Widen the date range or clear the filter.'
})

function packageName(group) {
  return parsePurl(group.purl)?.name || group.purl
}

function repositoriesLabel(count) {
  return count === 1 ? '1 repository' : `${Number(count || 0).toLocaleString()} repositories`
}

// rowKey identifies a repository row: a package in a repository branch, or without one.
function rowKey(item) {
  return `${item.purl}|${item.scm?.ID || ''}`
}

function urlParts(url) {
  return displayRepositoryURL(url).split(/(?<=\/)/)
}

function repositoryLabel(item) {
  return item.scm ? `${displayRepositoryURL(item.scm.URL)} · ${item.scm.Branch}` : 'no repository'
}

// summaryRow reads a package summary the way InventoryVersions reads a repository row.
// hasVulnerabilityStatus shows the advisories column once a version carries a status:
// none does when no vulnerability database is enabled.
const hasVulnerabilityStatus = computed(() => groups.value.some((group) =>
  [...(group.in_use || []), ...(group.available || [])].some((version) => version.vulnerability)))

const columnCount = computed(() => (hasVulnerabilityStatus.value ? 6 : 5))

// statusVersions picks the versions a row's status is about: the ones in use, what a
// repository runs, unless the filter asks for the available ones or none is in use. A row
// falling back on its available versions says so: nothing runs them yet.
function statusVersions(row) {
  if (props.filter?.role === 'available') {
    return { versions: row.available || [], role: 'available' }
  }
  if (row.in_use?.length) {
    return { versions: row.in_use, role: 'in_use' }
  }
  return { versions: row.available || [], role: 'available', note: 'Its available version' }
}

function summaryRow(group) {
  return { in_use: group.in_use, available: group.available, outdated: group.outdated_count > 0 }
}

function moreLabel(group) {
  const shown = group.scm_packages.length
  if (group.scm_count - shown > MORE_LIMIT) {
    return `Show ${MORE_LIMIT} more of ${group.scm_count.toLocaleString()} repositories`
  }
  return `Show all ${group.scm_count.toLocaleString()} repositories`
}

function isCollapsed(group) {
  return !expanded.value.has(group.purl)
}

function toggleCollapsed(group) {
  const next = new Set(expanded.value)
  if (!next.delete(group.purl)) {
    next.add(group.purl)
  }
  expanded.value = next
}

const allExpanded = computed(() => groups.value.length > 0 && groups.value.every((group) => expanded.value.has(group.purl)))

function toggleAll() {
  expanded.value = allExpanded.value ? new Set() : new Set(groups.value.map((group) => group.purl))
}

function isOpen(item) {
  return open.value.has(rowKey(item))
}

function toggleOpen(item) {
  const next = new Set(open.value)
  const key = rowKey(item)
  if (!next.delete(key)) {
    next.add(key)
  }
  open.value = next
}

let requestId = 0

// load fetches the current page. A silent load is the live refresh: it leaves the rows
// on screen if it fails, and does not report the page as loading.
async function load({ silent = false } = {}) {
  const id = ++requestId
  const edits = skipSequence
  isFetching.value = true
  if (!silent) {
    emit('loaded', false)
  }

  try {
    const data = await apiFetch('/inventory/purls/search', {
      method: 'POST',
      body: { ...inventoryRequestBody(props.filter), limit: itemsPerPage.value, page: page.value, scm_limit: SCM_LIMIT },
    })
    if (id !== requestId) return

    const loaded = (data?.purls || []).map((group) => ({ ...withSkipEdits(group, edits), loadingMore: false, moreError: null }))
    // A filter on one package asks for its repositories: show them.
    if (!silent && props.filter?.purl && loaded.length === 1) {
      expanded.value = new Set([...expanded.value, loaded[0].purl])
    }
    // A refresh reads again the repositories "Show all" read. One failing fails the load:
    // a silent one keeps the rows on screen rather than folding them back to the first.
    await Promise.all(loaded
      .filter((group) => morePages.has(group.purl))
      .map(async (group) => {
        group.scm_packages = withSkipEdits({ scm_packages: await readMore(group, morePages.get(group.purl)) }, edits).scm_packages
      }))
    if (id !== requestId) return

    groups.value = loaded
    total.value = data?.total_count || 0
    loadError.value = null
    markUpdated()
  } catch (error) {
    if (id !== requestId) return
    if (!silent) {
      loadError.value = describeLoadError(error, 'the inventory')
    }
  } finally {
    if (id === requestId) {
      isFetching.value = false
      hasLoaded.value = true
      if (!silent) {
        emit('loaded', true)
      }
    }
  }
}

// readMore reads the first pages of MORE_LIMIT repositories of a package.
async function readMore(group, pages) {
  const rows = []
  for (let p = 1; p <= pages; p++) {
    const data = await apiFetch('/inventory/scms/search', {
      method: 'POST',
      body: { ...inventoryRequestBody(props.filter), purl: group.purl, limit: MORE_LIMIT, page: p },
    })
    rows.push(...(data?.scm_packages || []))
  }
  return rows
}

// loadMore applies what it read to the group on screen when it answers: ignoring a
// version meanwhile replaces the group objects, and a new load or filter drops it. The
// live refresh waits for it, see useLiveRefresh below.
async function loadMore(group) {
  const pages = (morePages.get(group.purl) || 0) + 1
  const load = requestId
  const edits = skipSequence
  const current = () => (load === requestId ? groups.value.find((g) => g.purl === group.purl) : null)
  group.loadingMore = true
  group.moreError = null
  try {
    const rows = await readMore(group, pages)
    const target = current()
    if (target) {
      // An ignore that succeeded while the rows were on their way is newer than them.
      target.scm_packages = withSkipEdits({ scm_packages: rows }, edits).scm_packages
      morePages.set(group.purl, pages)
    }
  } catch (error) {
    const target = current()
    if (target) {
      target.moreError = describeLoadError(error, 'the repositories')
    }
  } finally {
    // The request owns its spinner: cleared on the group it started on, and on the one
    // on screen.
    group.loadingMore = false
    const target = current()
    if (target) {
      target.loadingMore = false
    }
  }
}

const SKIP_FIELDS = ['skipped', 'skipped_reason', 'skipped_by', 'skipped_at']

// skipEdits remembers each ignore change with its sequence number, so rows read before it
// landed take it over: see loadMore.
const skipEdits = new Map()
let skipSequence = 0

function applySkipEdits(list, since) {
  return (list || []).map((pkg) => {
    const edit = skipEdits.get(pkg.id)
    if (!edit || edit.sequence <= since) {
      return pkg
    }
    const next = { ...pkg }
    for (const field of SKIP_FIELDS) {
      next[field] = edit.updated[field]
    }
    return next
  })
}

// withSkipEdits applies to a package group, its summary and its repository rows, the
// ignore changes made since the sequence number since: a load answering after one was
// read before it.
function withSkipEdits(group, since) {
  return {
    ...group,
    ...(group.in_use ? { in_use: applySkipEdits(group.in_use, since) } : {}),
    ...(group.available ? { available: applySkipEdits(group.available, since) } : {}),
    scm_packages: (group.scm_packages || []).map((row) => ({
      ...row,
      in_use: applySkipEdits(row.in_use, since),
      available: applySkipEdits(row.available, since),
    })),
  }
}

// replace applies what the ignore control changed to every place showing the version:
// ignoring a version applies wherever it is used. Only the ignore fields change, so the
// counts each place carries stay.
function replace(updated) {
  const sequence = ++skipSequence
  skipEdits.set(updated.id, { updated, sequence })
  groups.value = groups.value.map((group) => withSkipEdits(group, sequence - 1))
}

function changePageSize() {
  page.value = 1
  load()
}

watch(() => props.filter, () => {
  open.value = new Set()
  expanded.value = new Set()
  morePages.clear()
  page.value = 1
  load()
}, { deep: true, immediate: true })

// A refresh waits while "Show all" reads: it would drop what that request reads.
useLiveRefresh(() => {
  if (!isFetching.value && !groups.value.some((group) => group.loadingMore)) {
    load({ silent: true })
  }
})
</script>

<style scoped>
.inventory-count {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 32px;
  margin-bottom: 4px;
}

.inventory-table-wrap {
  position: relative;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 4px;
  overflow: hidden;
}

.inventory-table__progress {
  position: absolute;
  inset: 0 0 auto 0;
  z-index: 1;
}

.inventory-table {
  width: 100%;
  border-collapse: collapse;
}

.inventory-table thead th {
  padding: 12px 8px;
  text-align: left;
  font-weight: 500;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.inventory-table td,
.inventory-table tbody th {
  padding: 6px 8px;
  vertical-align: middle;
  text-align: left;
  font-weight: inherit;
}

.inventory-table td,
.inventory-table th {
  box-sizing: border-box;
}

/* An exact width: the rail of the rows spanning the table is placed from it. */
.cell--toggle {
  width: 48px;
  padding-left: 0 !important;
  padding-right: 0 !important;
  text-align: center !important;
}

.cell--found {
  white-space: nowrap;
}

/* One shield per row, centred under its heading. */
.cell--advisories {
  width: 1%;
  white-space: nowrap;
  text-align: center !important;
}

.cell--actions {
  width: 1%;
  text-align: right !important;
  white-space: nowrap;
}

/* A package opens its group: a rule above it, its repositories below on a faint tint. */
.package-group + .package-group .package-row {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.package-row td,
.package-row th {
  padding-top: 12px !important;
  padding-bottom: 12px !important;
}

.repository-row,
.more-row,
.detail-row {
  background: rgba(var(--v-theme-on-surface), 0.025);
}

.repository-row + .repository-row td,
.detail-row + .repository-row td {
  border-top: 1px solid rgba(var(--v-border-color), calc(var(--v-border-opacity) * 0.6));
}

/* The repositories hang from their package: indented past the type chip, on a rail
   that runs down from it, in body-small type under the package's title. */
.repository-row .cell--main {
  position: relative;
  padding-left: 36px;
}

.repository-row .cell--main::before,
.more-row td::before,
.detail-row td::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 26px;
  border-left: 1px solid rgba(var(--v-theme-on-surface), 0.18);
}

.repository-row .cell--main::after {
  content: "";
  position: absolute;
  top: 50%;
  left: 26px;
  width: 8px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.18);
}

/* These rows span the toggle column too: the rail sits past it. */
.more-row td,
.detail-row td {
  position: relative;
}

.more-row td::before,
.detail-row td::before {
  left: 74px;
}

.detail-row td {
  padding: 0 16px 8px 92px;
}

.more-row td {
  padding: 2px 8px 8px 80px;
}

.package-cell {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-width: 12rem;
}

.package-cell__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}

.package-cell__type {
  flex: none;
}

.package-cell__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.package-cell__name {
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.4;
  text-align: left;
  overflow-wrap: anywhere;
  color: rgb(var(--v-theme-primary));
  text-decoration: underline;
  text-decoration-color: rgba(var(--v-theme-primary), 0.4);
  text-underline-offset: 3px;
  cursor: pointer;
}

.package-cell__name:hover,
.package-cell__name:focus-visible {
  text-decoration-color: currentColor;
}

.package-cell__summary {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}

.package-cell__summary strong {
  font-weight: 600;
  color: rgb(var(--v-theme-on-surface));
}

.inventory-qualifiers {
  overflow-wrap: anywhere;
  line-height: 1.35;
}

/* The toggle stays beside the text; the text wraps on its own. */
.repository-cell {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.repository-cell__toggle {
  flex: none;
}

.repository-cell__text {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 8px;
  min-width: 0;
}

.repository-cell__toggle {
  margin-left: -2px;
}

.repository-cell__url {
  font-size: 0.875rem;
  overflow-wrap: break-word;
}

.repository-cell__branch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.inventory-empty {
  padding: 48px 16px;
  text-align: center;
}

.inventory-pager {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 16px;
  margin-top: 12px;
}

.inventory-pager__size {
  flex: 0 0 11rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Phones and narrow tablets: each row stacks, the toggle on the left, the name and the
   link on top, the versions and the date under them. */
@media (max-width: 959.98px) {
  .inventory-table thead {
    display: none;
  }

  .inventory-table,
  .inventory-table tbody {
    display: block;
  }

  .package-row,
  .repository-row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    grid-template-areas:
      "toggle main actions"
      ". versions versions"
      ". found advisories";
    align-items: center;
  }

  .package-row > *,
  .repository-row > * {
    display: block;
    padding: 2px 8px !important;
    border: 0 !important;
  }

  .package-row {
    padding: 8px 0;
  }

  .repository-row {
    padding: 6px 0;
  }

  .repository-row + .repository-row,
  .detail-row + .repository-row {
    border-top: 1px solid rgba(var(--v-border-color), calc(var(--v-border-opacity) * 0.6));
  }

  .cell--toggle { grid-area: toggle; width: auto; }
  .cell--main { grid-area: main; }
  .cell--versions { grid-area: versions; }
  .cell--found { grid-area: found; font-size: 0.75rem; color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)); }
  .cell--actions { grid-area: actions; width: auto; }
  .cell--advisories { grid-area: advisories; justify-self: end; width: auto; }

  .repository-row .cell--main {
    padding-left: 24px !important;
  }

  .repository-row .cell--main::before,
  .repository-row .cell--main::after {
    left: 8px;
  }

  .more-row td::before,
  .detail-row td::before {
    left: 48px;
  }

  .package-cell {
    min-width: 0;
  }

  .repository-cell__text > .v-icon {
    display: none;
  }

  .detail-row,
  .more-row {
    display: block;
  }

  .detail-row td,
  .more-row td {
    display: block;
    padding: 0 12px 8px 64px;
  }
}
</style>
