<template>
  <!-- No horizontal padding below sm. Both views already mount this inside their own
       v-container and v-col, so px-6 here would add a second set of gutters. On a 360px
       phone that is 48px more, on top of the nav rail (56) and the expansion panel (48).
       It pushed the date labels onto two lines and stacked the slider ticks. -->
  <v-container
      class="py-8 px-0 px-sm-6"
      fluid
  >
    <v-form
      ref="form"
      v-model="filterForm"
      @submit.prevent="applyFilter"
    >
      <LoadError
        v-if="scmLoadError"
        class="mb-4"
        title="Git repositories could not be loaded"
        :message="scmLoadError"
        @retry="getSCMSData"
      />

      <!-- An older link named a repository and a branch; the branch is gone from the list,
           so nothing searches rather than every branch of the repository. -->
      <p v-if="legacyBranchUnresolved" class="text-body-medium text-error mb-4" role="alert">
        This link narrows to the branch <span class="text-mono">{{ legacyBranch.branch }}</span> of
        <span class="text-mono">{{ legacyBranchRepository }}</span>, which no pipeline reports anymore.
        Pick the branches to show, then apply the filter.
      </p>

      <!-- A link from a branch of the dashboard, or from the inventory, narrows to that one
           branch. It replaces the repository and branch pickers until it is removed: the
           API adds them up, so picking repositories next to it would widen the link. -->
      <div v-if="showRepositoryBranch && isRestrictedSCM()" class="d-flex flex-wrap align-center ga-2">
        <v-chip
          closable
          variant="tonal"
          prepend-icon="mdi-source-branch"
          :close-label="`Stop narrowing to ${restrictedSCMLabel}`"
          @click:close="resetRestrictedSCM"
        >
          Only&nbsp;<span class="text-mono">{{ restrictedSCMLabel }}</span>
        </v-chip>
        <span class="text-body-small text-medium-emphasis">From a link. Remove it to pick repositories.</span>
      </div>
      <RepositoryBranchesFilter
        v-else-if="showRepositoryBranch"
        v-model:repositories="repositories"
        v-model:branches="branches"
        :scms="scms"
        :resolved="scmsResolved"
        with-no-repository
      />

        <!-- Advanced Filter Expansion Panel -->
        <v-expansion-panels
          v-model="expandedPanels"
          class="mt-4"
          elevation="0"
          multiple
        >
          <v-expansion-panel>
            <v-expansion-panel-title>
              <div class="d-flex flex-wrap align-center ga-2">
                <span class="d-flex align-center">
                  <v-icon class="mr-2" aria-hidden="true">mdi-filter-outline</v-icon>
                  Advanced filter
                </span>
                <!-- What is currently applied, readable without opening the panel. -->
                <span class="text-body-small text-medium-emphasis">{{ filterSummary }}</span>
              </div>
            </v-expansion-panel-title>
            <v-expansion-panel-text>
              <!-- Label Key and Value Selection -->
              <div v-for="(label, index) in selectedLabels" :key="index">
                <v-row class="align-center">
                  <v-col cols="12" sm="5">
                    <v-select
                      variant="outlined"
                      label="Label"
                      :items="labelKeys"
                      prepend-inner-icon="mdi-label"
                      v-model="label.key"
                      clearable
                      @update:model-value="onLabelKeyChange(index)"
                    ></v-select>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-select
                      variant="outlined"
                      label="Value"
                      :items="getLabelValuesForIndex(index)"
                      prepend-inner-icon="mdi-label-multiple"
                      v-model="label.value"
                      clearable
                      :disabled="!label.key"
                      @update:model-value="onLabelValueChange(index)"
                    ></v-select>
                  </v-col>
                  <v-col cols="12" sm="1" class="mb-5">
                    <v-spacer></v-spacer>
                    <v-btn
                      icon="mdi-delete"
                      size="small"
                      color="error"
                      :aria-label="label.key ? `Remove label filter ${label.key}` : 'Remove this label filter'"
                      @click="removeLabelRow(index)"
                      v-if="selectedLabels.length > 1"
                    ></v-btn>
                    <v-btn
                      icon="mdi-plus"
                      size="small"
                      aria-label="Add another label filter"
                      @click="addLabelRow"
                      v-if="index === selectedLabels.length - 1"
                      :disabled="!canAddNewLabelRow()"
                    ></v-btn>
                  </v-col>
                </v-row>
              </div>
                <!-- Pipeline Result and Open Pull Request Selection

                     Users pick these two from their name alone. The other controls can
                     be checked against the rows they return, so only these items have a
                     subtitle explaining what each one means.

                     They sit side by side because they are read together. A pipeline
                     reports a success when it had nothing to change, including when the
                     change is already waiting in an unmerged pull request, and combining
                     the two filters finds those. They stay two controls (not one list of
                     five) because an open pull request is independent of the result. -->
                <v-row>
                  <v-col cols="12" md="6">
                    <v-select
                      variant="outlined"
                      label="Pipeline result"
                      :items="pipelineResults"
                      :item-props="true"
                      item-value="value"
                      prepend-inner-icon="mdi-list-status"
                      v-model="selectedResults"
                      multiple
                      chips
                      closable-chips
                      clearable
                      hint="Leave empty to show every result"
                      persistent-hint
                    ></v-select>
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-select
                      variant="outlined"
                      label="Open pull request"
                      :items="openActionOptions"
                      :item-props="true"
                      item-value="value"
                      prepend-inner-icon="mdi-source-pull"
                      v-model="selectedOpenAction"
                      clearable
                      hint="Leave empty to show pipelines whether or not one is open"
                      persistent-hint
                    ></v-select>
                  </v-col>
                </v-row>
                <DateRangeSlider v-model="dateRange" />
            </v-expansion-panel-text>
          </v-expansion-panel>
        </v-expansion-panels>

        <!-- Filter repository-->
        <!--<v-btn type="submit" color="primary" :disabled="!filterForm">Filter</v-btn>-->

        <div
          align="center"
          justify="center"
          class="py-4"
        >
          <v-btn
            class="pr-4"
            @click="applyFilter"
          >Apply filter</v-btn>

        </div>
    </v-form>
  </v-container>
</template>

<script>
import router from '../../router'

import { apiFetch, describeLoadError } from '@/composables/api';
import LoadError from '../LoadError.vue';
import { DEFAULT_DATE_RANGE, getMaxDateStep, dateRangeWindow, describeDateRange, sanitizeDateRange } from '@/composables/date';
import DateRangeSlider from '../DateRangeSlider.vue';
import { subscribeRefresh } from '@/composables/live';
import { PIPELINE_RESULTS, PIPELINE_RESULT_VALUES, OPEN_ACTION_OPTIONS, OPEN_ACTION_VALUES, openActionToQuery } from '@/composables/status';
import { encodeFilterState, decodeFilterState } from '@/composables/filter';
import { NO_REPOSITORY, isOverScmLimits, sanitizeBranches, sanitizeRepositories, scmSelection } from '@/composables/scm';
import { displayRepositoryURL } from '@/composables/url';
import RepositoryBranchesFilter from './RepositoryBranchesFilter.vue';


export default {
  name: 'PipelineSCMS',

  components: {
    DateRangeSlider,
    LoadError,
    RepositoryBranchesFilter,
  },

  props: {
    showRepositoryBranch: {
      type: Boolean,
      default: true,
    },
  },

  emits: ['loaded', 'update-filter'],

  data: () => ({
    filterForm: false,
    scms: [],
    scmsResolved: false,  // The scm list loaded or failed: an unknown repository is then marked
    repositories: [],  // Repository urls, every branch of each; empty meaning all of them
    branches: [],  // { id, repository }: narrows its repository to the branches picked
    restrictedSCM: "",  // An scm id from a link, narrowing to that one branch
    dateRange: [...DEFAULT_DATE_RANGE],  // [start step, end step] by default
    labelKeys: [],
    labelValuesByKey: {},  // Map to store label values for each key
    labelsRequest: 0,  // Bumped by every label refresh, so older responses can be dropped
    labelsSteps: null,  // The dateRange the label lists were loaded for, as "newest,oldest"
    selectedLabels: [{ key: null, value: null }],  // Array of label selections
    selectedResults: [],  // Pipeline results to keep, empty meaning all of them
    pipelineResults: PIPELINE_RESULTS,
    selectedOpenAction: null,  // "open", "none", or null meaning both
    openActionOptions: OPEN_ACTION_OPTIONS,
    debounceTimer: null,
    expandedPanels: [],
    scmLoadError: null,
    legacyBranch: null,  // { repository, branch } of an older link, until the scm list resolves it
    legacyBranchUnresolved: false,  // The scm list does not know that branch: nothing searches
    hasApplied: false,  // The first filter applied tells the page it can search
  }),

  // The label lists follow the live refresh like the reports and charts they filter.
  // Without it a page left open never offered a label first reported after it loaded.
  mounted() {
    this.stopRefresh = subscribeRefresh(() => this.refreshLabels())
  },

  beforeUnmount() {
    this.stopRefresh?.();
    clearTimeout(this.debounceTimer);
  },

  computed: {
    // restrictedSCMLabel names the branch a link narrows to, or its id until the list
    // loads or when the list does not know it.
    restrictedSCMLabel() {
      const scm = this.scms.find((item) => item.ID === this.restrictedSCM)
      return scm ? `${displayRepositoryURL(scm.URL)} · ${scm.Branch}` : this.restrictedSCM
    },

    legacyBranchRepository() {
      return displayRepositoryURL(this.legacyBranch?.repository || '')
    },

    filterSummary() {
      const parts = [describeDateRange(this.dateRange)]

      if (this.selectedResults.length > 0) {
        parts.push(this.pipelineResults
          .filter((result) => this.selectedResults.includes(result.value))
          .map((result) => result.title)
          .join(', '))
      }

      const openAction = this.openActionOptions.find((option) => option.value === this.selectedOpenAction)
      if (openAction) {
        parts.push(openAction.title)
      }

      const labelCount = this.selectedLabels.filter((label) => label.key).length
      if (labelCount > 0) {
        parts.push(labelCount === 1 ? '1 label' : `${labelCount} labels`)
      }

      return parts.join(' · ')
    },

    hasActiveAdvancedFilters() {
      return this.selectedLabels.some(label => label.key !== null) || this.selectedResults.length > 0 || this.selectedOpenAction !== null
    },

  },

  methods: {
    // sanitizeResults keeps only the results the API knows about, so a hand-edited
    // URL or an outdated link cannot turn into a query matching nothing.
    sanitizeResults(value) {
      if (!Array.isArray(value)) {
        return []
      }

      return [...new Set(value.filter((result) => PIPELINE_RESULT_VALUES.includes(result)))]
    },

    // sanitizeOpenAction does the same as sanitizeResults for the open action. Anything
    // the API would not understand becomes "no filter", so the query still matches.
    sanitizeOpenAction(value) {
      return OPEN_ACTION_VALUES.includes(value) ? value : null
    },

    // The summary doughnuts call toggleResult when someone clicks a segment. Clicking
    // the same segment again clears the filter, so the reader does not have to scroll
    // up to undo it.
    //
    // Some segments split a result on whether a pull request is still open. Those call
    // toggleResultWithOpenAction instead, so both filters are set together.
    toggleResult(result) {
      const sanitized = this.sanitizeResults([result])
      if (sanitized.length === 0) {
        return
      }

      this.selectedResults = this.selectedResults.includes(sanitized[0])
        ? this.selectedResults.filter((selected) => selected !== sanitized[0])
        : [...this.selectedResults, sanitized[0]]

      // Open the panel so the reader sees what changed. It is collapsed by default, and
      // a filter the reader cannot see is hard to undo.
      if (!this.expandedPanels.includes(0)) {
        this.expandedPanels = [...this.expandedPanels, 0]
      }

      this.applyFilter()
    },

    // Segments split on the open action call toggleResultWithOpenAction. Clicking
    // "succeeded, waiting to be merged" sets both the result and the open action in one
    // go, so the reader never ends up with half of the filter applied.
    toggleResultWithOpenAction(result, openAction) {
      const wasSelected = this.selectedResults.includes(result) && this.selectedOpenAction === openAction

      this.selectedResults = wasSelected ? [] : [result]
      this.selectedOpenAction = wasSelected ? null : this.sanitizeOpenAction(openAction)

      if (!this.expandedPanels.includes(0)) {
        this.expandedPanels = [...this.expandedPanels, 0]
      }

      this.applyFilter()
    },

    // getSCMSData loads the repositories the picker offers. It only feeds the picker
    // and the name of a linked branch: the filter applies without it.
    async getSCMSData() {
      this.scmLoadError = null
      try {
        const data = await apiFetch('/pipeline/scms');
        this.scms = data.scms || []
        // A retry after the list failed resolves the branch of an older link at last.
        if (this.legacyBranch && this.legacyBranchUnresolved) {
          this.legacyBranchUnresolved = false
          this.resolveLegacyBranch()
          if (!this.legacyBranchUnresolved) {
            this.applyFilter()
          }
        }
      } catch (error) {
        console.error('Error fetching SCM data:', error)
        this.scmLoadError = describeLoadError(error, 'the Git repositories')
      } finally {
        this.scmsResolved = true
      }
    },

    // restoreRepositories reads the repositories and branches of a shared filter. Before
    // several could be picked, it held one repository and one branch name: the branch is
    // kept aside until the scm list tells its id, see resolveLegacyBranch.
    restoreRepositories(state) {
      if (Array.isArray(state.repositories)) {
        this.repositories = sanitizeRepositories(state.repositories)
        this.branches = sanitizeBranches(state.branches)
      } else if (typeof state.repository === 'string') {
        this.repositories = sanitizeRepositories(state.repository)
        this.branches = []
        const branch = typeof state.branch === 'string' ? state.branch.trim() : ''
        if (this.repositories.length === 1 && branch) {
          this.legacyBranch = { repository: this.repositories[0], branch }
        }
      }
    },

    // resolveLegacyBranch narrows the repository of an older link to its branch, by the
    // scm id the list gives that pair. Without one, nothing searches until the reader
    // picks: every branch of the repository would widen the link.
    resolveLegacyBranch() {
      if (!this.legacyBranch) {
        return
      }
      const { repository, branch } = this.legacyBranch
      const scm = this.scms.find((item) => item.URL === repository && item.Branch === branch)
      if (scm) {
        this.branches = [{ id: scm.ID, repository }]
        this.legacyBranch = null
      } else {
        this.legacyBranchUnresolved = true
      }
    },

    isRestrictedSCM() {
      return this.restrictedSCM != ""
    },

    // timeWindow turns dateRange into API timestamps. It reads the clock on every call:
    // a computed would cache "now" until the range changed, so a page left open kept
    // asking for the window it was loaded with.
    //
    // dateRange[0] is the step closest to now and dateRange[1] the furthest back, so
    // the range starts at the second entry. The API also accepts the two in the wrong
    // order, which is why this code read them backwards for a long time without
    // breaking anything.
    timeWindow() {
      return dateRangeWindow(this.dateRange)
    },

    selectedLabelKeys() {
      return [...new Set(this.selectedLabels.map((label) => label.key).filter(Boolean))]
    },

    // fetchLabelKeys and fetchLabelValues return null when the request fails, so a
    // failed background refresh keeps the lists it already had.
    async fetchLabelKeys(range) {
      try {
        const data = await apiFetch(`/pipeline/labels?keyonly=true&start_time=${encodeURIComponent(range.start)}&end_time=${encodeURIComponent(range.end)}`);
        return data.labels || [];
      } catch (error) {
        console.error('Error fetching label keys:', error);
        return null;
      }
    },

    async fetchLabelValues(labelKey, range) {
      try {
        const data = await apiFetch(`/pipeline/labels?key=${encodeURIComponent(labelKey)}&start_time=${encodeURIComponent(range.start)}&end_time=${encodeURIComponent(range.end)}`);
        return [...new Set((data.labels || []).map(label => label.value))];
      } catch (error) {
        console.error('Error fetching label values:', error);
        return null;
      }
    },

    // refreshLabels reloads the keys, and the values of every selected key, for the
    // current window. Each call supersedes the previous one: a slow response for an
    // older window is dropped instead of overwriting a newer list.
    async refreshLabels() {
      const request = ++this.labelsRequest
      const steps = this.dateRange.join()
      const range = this.timeWindow()
      const keys = this.selectedLabelKeys()

      const [labelKeys, ...values] = await Promise.all([
        this.fetchLabelKeys(range),
        ...keys.map((key) => this.fetchLabelValues(key, range)),
      ])
      if (request !== this.labelsRequest) {
        return
      }

      // A failed request keeps the previous list only while the range is the one it was
      // loaded for. After a range change it would offer labels the new range may not have.
      const sameRange = steps === this.labelsSteps
      this.labelsSteps = steps

      this.labelKeys = labelKeys ?? (sameRange ? this.labelKeys : [])

      const valuesByKey = {}
      keys.forEach((key, index) => {
        const keyValues = values[index] ?? (sameRange ? this.labelValuesByKey[key] : null)
        if (keyValues) {
          valuesByKey[key] = keyValues
        }
      })
      this.labelValuesByKey = valuesByKey

      // A key picked while this refresh was in flight is not in it.
      this.selectedLabelKeys().forEach((key) => this.loadLabelValues(key))
    },

    // loadLabelValues fetches the values of one key unless the current window already
    // has them.
    async loadLabelValues(labelKey) {
      if (!labelKey || this.labelValuesByKey[labelKey]) {
        return
      }

      const request = this.labelsRequest
      const values = await this.fetchLabelValues(labelKey, this.timeWindow())
      if (request !== this.labelsRequest || values === null) {
        return
      }

      this.labelValuesByKey[labelKey] = values
    },

    // resetRestrictedSCM drops the branch a link narrowed to, keeping the rest of the
    // filter, and brings the repository picker back.
    resetRestrictedSCM() {
      this.restrictedSCM = ""
      this.applyFilter()
    },

    loadFilterFromURL() {
      try {
        const decoded = decodeFilterState(router.currentRoute.value.query.filter)
        if (!decoded) {
          return false
        }

        this.dateRange = sanitizeDateRange(decoded.dateRange, getMaxDateStep()) || this.dateRange

        if (Array.isArray(decoded.selectedLabels)) {
          const restoredLabels = decoded.selectedLabels
            .filter((item) => item && typeof item === 'object')
            .map((item) => ({
              key: item.key || null,
              value: item.value || null,
            }))
          this.selectedLabels = restoredLabels.length > 0 ? restoredLabels : [{ key: null, value: null }]
        }

        this.selectedResults = this.sanitizeResults(decoded.selectedResults)
        this.selectedOpenAction = this.sanitizeOpenAction(decoded.selectedOpenAction)

        if (this.showRepositoryBranch) {
          this.restoreRepositories(decoded)
        }

        return true
      } catch (error) {
        console.warn('Unable to load SCM filter from URL parameter', error)
        return false
      }
    },

    // applyFilter searches with the fields, and returns false, searching nothing, when the
    // picks are over what the API accepts.
    applyFilter() {
      // The picker shows why: the API refuses more.
      if (isOverScmLimits(this.repositories, this.branches)) {
        return false
      }
      // The reader applying a filter takes over from an older link's branch.
      this.legacyBranchUnresolved = false
      this.legacyBranch = null

      const range = this.timeWindow()
      var newFilter = {
        startTime: range.start,
        endTime: range.end,
      }

      if (this.showRepositoryBranch) {
        if (this.isRestrictedSCM()) {
          newFilter.scmid = this.restrictedSCM
        } else {
          const selection = scmSelection(this.repositories, this.branches, { withNoRepository: true })
          if (selection.repositories.length > 0) {
            newFilter.repositories = selection.repositories
          }
          if (selection.scmids.length > 0) {
            newFilter.scmids = selection.scmids
          }
        }
      }

      // Build labels as map[string]string as expected by the API.
      // An empty value means: filter by key regardless of value.
      const labels = {};
      const seen = new Set();
      for (const label of this.selectedLabels) {
        if (label.key) {
          if (seen.has(label.key)) {
            continue;
          }

          seen.add(label.key);
          labels[label.key] = label.value || "";
        }
      }
      if (Object.keys(labels).length > 0) {
        newFilter.labels = labels;
      }

      if (this.selectedResults.length > 0) {
        newFilter.results = [...this.selectedResults];
      }

      // The API reads the open action as an optional boolean. An unset filter must be
      // left out of the body: sending false would drop every pipeline with an open pull
      // request.
      const openAction = openActionToQuery(this.selectedOpenAction);
      if (openAction !== undefined) {
        newFilter.openAction = openAction;
      }

      // The URL is the only place the filter is kept: a reload, a bookmark or a shared
      // link brings it back, and a view reached any other way starts from the default.
      // Nothing is saved in the browser, so one view's filter never leaks into another.
      const urlState = {
        dateRange: this.dateRange,
        selectedLabels: this.selectedLabels,
        selectedResults: this.selectedResults,
        selectedOpenAction: this.selectedOpenAction,
      }
      if (this.showRepositoryBranch) {
        urlState.repositories = this.repositories
        urlState.branches = this.branches
      }
      // router.replace is asynchronous: the route can still hold the scmid a reset just
      // dropped, so it goes here too.
      const query = { ...router.currentRoute.value.query, filter: encodeFilterState(urlState) }
      if (!this.isRestrictedSCM()) {
        delete query.scmid
      }
      router.replace({ query }).catch(() => {})

      this.$emit('update-filter', newFilter)
      // The page searches once a filter applies: a link it cannot apply searches nothing.
      if (!this.hasApplied) {
        this.hasApplied = true
        this.$emit('loaded', true)
      }
      return true
    },


    getLabelValuesForIndex(index) {
      const labelKey = this.selectedLabels[index].key;
      const values = this.labelValuesByKey[labelKey] || [];
      
      // Filter out values that are already selected with this key in other rows
      return values.filter(value => {
        return !this.selectedLabels.some((label, i) => {
          if (i === index) return false; // Don't compare with itself
          return label.key === labelKey && label.value === value;
        });
      });
    },

    async onLabelKeyChange(index) {
      const labelKey = this.selectedLabels[index].key;

      const isDuplicateKey = this.selectedLabels.some((selectedLabel, selectedIndex) => {
        if (selectedIndex === index || !labelKey) {
          return false;
        }

        return selectedLabel.key === labelKey;
      });

      if (isDuplicateKey) {
        this.selectedLabels[index].key = null;
        this.selectedLabels[index].value = null;
        return;
      }

      // Clear value when key changes. It has to happen before the values load: a live
      // refresh can fill them in first, and a value picked from those would be lost.
      this.selectedLabels[index].value = null;
      if (labelKey) {
        await this.loadLabelValues(labelKey);
      }
    },

    onLabelValueChange(index) {
      const label = this.selectedLabels[index];
      if (!label.key || !label.value) {
        return;
      }

      const isDuplicatePair = this.selectedLabels.some((selectedLabel, selectedIndex) => {
        if (selectedIndex === index) {
          return false;
        }

        return selectedLabel.key === label.key && selectedLabel.value === label.value;
      });

      if (isDuplicatePair) {
        this.selectedLabels[index].value = null;
      }
    },

    canAddNewLabelRow() {
      // Don't allow adding a new row if the last row is incomplete
      const lastLabel = this.selectedLabels[this.selectedLabels.length - 1];
      return !!lastLabel.key;
    },

    addLabelRow() {
      if (this.canAddNewLabelRow()) {
        this.selectedLabels.push({ key: null, value: null });
      }
    },

    removeLabelRow(index) {
      if (this.selectedLabels.length > 1) {
        this.selectedLabels.splice(index, 1);
      }
    },
  },

  watch: {
      dateRange() {
        // Debounce label refresh to avoid an API call on every slider tick
        clearTimeout(this.debounceTimer)
        this.debounceTimer = setTimeout(() => {
          this.refreshLabels()
        }, 500)
      },
  },

  async created() {
    try {
        this.loadFilterFromURL()
        if (this.hasActiveAdvancedFilters) {
          this.expandedPanels = [0]
        }
        this.$emit('loaded', false)
        if (this.showRepositoryBranch) {
          const scmid = typeof router.currentRoute.value.query.scmid === 'string' ? router.currentRoute.value.query.scmid.trim() : ''
          // An scmid picks the selection: an older link's branch has nothing left to narrow.
          if (scmid) {
            this.legacyBranch = null
          }
          // A link from a version used without a repository: the "No Git repository" pick,
          // which every search reads, rather than a branch.
          if (scmid === NO_REPOSITORY) {
            this.repositories = [NO_REPOSITORY]
            this.branches = []
          } else if (scmid) {
            this.restrictedSCM = scmid
          }
          // The repository list only feeds the picker: the filter applies without it, but
          // for the branch of an older link, which only the list resolves.
          const scmsLoaded = this.getSCMSData()
          if (this.legacyBranch) {
            await scmsLoaded
            this.resolveLegacyBranch()
          }
        }
        await this.refreshLabels()
        if (!this.legacyBranchUnresolved && !this.applyFilter()) {
          this.$nextTick(() => this.$refs.form?.validate())
        }
    } catch (error) {
      console.error(error);
    }
  },
}
</script>

