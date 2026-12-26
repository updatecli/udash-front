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
      title="Reports"
      icon="mdi-book-open-variant"
    />
    <v-row>
      <v-col
        cols="12"
      >

        <PipelineSCMFilter
          ref="scmFilter"
          :show-repository-branch="true"
          @update-filter="updateFilter"
          @loaded="setFilterLoaded"
        />

        <!-- Set by a link from the inventory or a pipeline's source. Like the rest of the
             filter, it narrows the whole page: the summary, the pull requests and the
             reports. -->
        <div v-if="packageFilter.purl" class="package-filter mt-3">
          <v-chip
            closable
            variant="tonal"
            prepend-icon="mdi-package-variant-closed"
            :close-label="`Stop filtering on ${packageFilter.purl}`"
            @click:close="clearPackageFilter"
          >
            Handling&nbsp;<span class="text-mono">{{ packageLabel }}</span>
          </v-chip>
          <span v-if="versionError" class="text-body-small text-error" role="alert">
            {{ versionError }}. Remove the package filter, or correct the version in the link.
          </span>
          <span v-else-if="packageFilter.version" class="text-body-small text-medium-emphasis">
            Reports show the latest run of each pipeline.
          </span>
        </div>
      </v-col>
    </v-row>
    <v-row>
      <v-col
        cols="12"
      >
        <!-- Add explanatory header -->
        <div class="mb-3">
          <h2 class="text-title-large d-flex align-center">
            Latest results
          </h2>
          <p class="text-body-small text-medium-emphasis mb-0">
            Result of the most recent run of each pipeline<template v-if="packageFilter.purl"> handling <span class="text-mono">{{ packageLabel }}</span></template><template v-if="filter.scmid"> on this branch</template>. Select a result to filter the reports below.
          </p>
        </div>

        <PipelineSCMSummary
          v-if="isSearchable"
          :hideButton=true
          :filter="reportsFilter"
          :fullWidth=true
          :disableLinks=true
          :hideRepositoryTitle="!!filter.scmid"
          :show-activity="false"
          start-collapsed
          hide-empty-branches
          @update-filter="updateFilter"
          @toggle-result="toggleResult"
          @loaded="setSummaryLoaded"
          class="align-center justify-center"
        />
      </v-col>
    </v-row>
    <!-- The pull requests still open on what the filter selects, once each, whichever page
         of reports below they come from. -->
    <v-row v-if="isSearchable && filter.openAction !== false">
      <v-col
        cols="12"
      >
        <PullRequestList
          :filter="reportsFilter"
          paginated
          :limit="5"
          heading-class="text-title-large"
          count-qualifier="in this period"
          empty="No pull request matches this filter."
        />
      </v-col>
    </v-row>
    <p
      v-else-if="isSearchable"
      class="reports-note text-body-small text-medium-emphasis"
    >
      Pull requests are hidden while the filter keeps only pipelines without one.
    </p>
    <v-row>
      <v-col
        cols="12"
      >
        <!-- Add explanatory header for pipeline reports -->
        <div class="mb-3">
          <h2 class="text-title-large d-flex align-center">
            All reports
          </h2>
        </div>

        <PipelineReports
          v-if="isSearchable"
          :filter="reportsFilter"
          @update-filter="updateFilter"
          @loaded="setReportsLoaded"
        />
      </v-col>
    </v-row>

  </v-container>
</template>

<script>

import PipelineReports from '../../components/pipeline/reports.vue';
import PageTitle from '../../components/PageTitle.vue';
import PullRequestList from '../../components/PullRequestList.vue';

import PipelineSCMSummary from '../../components/scm/_summary.vue';
import PipelineSCMFilter from '../../components/scm/_filter.vue';
import { parsePurl, validateVersion } from '@/composables/inventory';

export default {
  name: 'PipelineReportsView',
  beforeUnmount() {
    this.cancelAutoUpdate();
  },
  components: {
    PageTitle,
    PipelineReports,
    PullRequestList,
    PipelineSCMFilter,
    PipelineSCMSummary
  },
  data: () => ({
    isFilterLoaded: false,
    isSummaryLoaded: false,
    isReportsLoaded: false,
    isLoading: true,
    filter: {},
    packagePurl: '',
    packageVersion: '',
  }),

  computed: {
    // packageFilter is the package the page is narrowed to, from the purl and version
    // parameters a link set. It reads them through packagePurl and packageVersion, which
    // only change with them: the scm filter rewrites the query on every apply, and a new
    // object here would refetch the reports and send them back to the first page.
    packageFilter() {
      return { purl: this.packagePurl, version: this.packagePurl ? this.packageVersion : '' }
    },
    packageLabel() {
      const name = parsePurl(this.packageFilter.purl)?.name || this.packageFilter.purl
      return this.packageFilter.version ? `${name} ${this.packageFilter.version}` : name
    },
    // versionError tells a version from a link the API would refuse, such as one without
    // a digit: the searches wait until the package filter is removed.
    versionError() {
      const result = this.packageFilter.version ? validateVersion(this.packageFilter.version) : true
      return result === true ? '' : result
    },
    isSearchable() {
      return this.isFilterLoaded && !this.versionError
    },
    // reportsFilter is the filter every section reads: the scm filter's, plus the package.
    reportsFilter() {
      if (!this.packageFilter.purl) {
        return this.filter
      }
      return { ...this.filter, ...this.packageFilter }
    },
  },

  watch: {
    isFilterLoaded: function() {
      this.isLoading = !this.isAllComponentsLoaded()
    },
    isSummaryLoaded: function() {
      this.isLoading = !this.isAllComponentsLoaded()
    },
    isReportsLoaded: function() {
      this.isLoading = !this.isAllComponentsLoaded()
    },
    isLoading: function (val) {
      clearTimeout(this.loadingTimer)
      if (val) {
        this.loadingTimer = setTimeout(() => {
          this.isLoading = false
        }, 10000)
      }
    },
    '$route.query.purl': {
      handler(value) {
        this.packagePurl = typeof value === 'string' ? value : ''
      },
      immediate: true,
    },
    '$route.query.version': {
      handler(value) {
        this.packageVersion = typeof value === 'string' ? value : ''
      },
      immediate: true,
    },
    filter: function() {
      // If the filter is changed, we need to wait for the summary and reports to be updated
      this.setSummaryLoaded(false)
      this.setReportsLoaded(false)
    }
  },

  methods: {
    isFilterData : function() {
      return Object.keys(this.filter).length !== 0 && this.isFilterLoaded;
    },
    cancelAutoUpdate: function() {
      clearTimeout(this.loadingTimer);
    },
    setFilterLoaded: function(state) {
      this.isFilterLoaded = state;
      this.isSummaryLoaded = false;
      this.isReportsLoaded = false;
    },
    setSummaryLoaded: function(state) {
      this.isSummaryLoaded = state;
    },
    setReportsLoaded: function(state) {
      this.isReportsLoaded = state;
    },
    clearPackageFilter: function() {
      const query = { ...this.$route.query }
      delete query.purl
      delete query.version
      this.$router.replace({ query }).catch(() => {})
    },
    updateFilter: function(filter) {
      this.filter = filter;
    },
    // The summary doughnuts narrow the filter instead of filtering themselves. They keep
    // showing the whole breakdown of the branch while the reports below shrink to the
    // clicked result. The filter owns that state, so we pass the value to it instead of
    // keeping a second copy here.
    //
    // openAction is set only by the segments standing for one half of a result split on
    // whether a pull request is still open. Both dimensions are then handed over
    // together, so the reports below never show a half applied filter.
    toggleResult: function(result, openAction) {
      if (openAction === undefined) {
        this.$refs.scmFilter?.toggleResult(result);
        return;
      }

      this.$refs.scmFilter?.toggleResultWithOpenAction(result, openAction ? 'open' : 'none');
    },
    isAllComponentsLoaded: function() {
      // A version the API refuses searches nothing: there is nothing to wait for.
      if (this.isFilterLoaded && this.versionError) {
        return true
      }
      if (this.isFilterLoaded && this.isSummaryLoaded && this.isReportsLoaded) {
        return true
      }
      return false
    },
  }
}
</script>

<style scoped>
.package-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
}

.reports-note {
  margin: 0 0 8px;
}
</style>
