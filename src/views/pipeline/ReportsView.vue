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
            A version shows the latest run of each pipeline: the inventory only knows what each one handles now.
          </span>
        </div>
      </v-col>
    </v-row>
    <v-row>
      <v-col
        cols="12"
      >
        <!-- Every run of the pipelines the filter keeps, newest first. The state of each
             repository and its open pull requests live on the dashboard; this page is the
             history behind them. -->
        <div class="reports-heading mb-3">
          <h2 class="text-title-large">{{ isLatestOnly ? 'Latest runs' : 'All runs' }}</h2>
          <v-switch
            :model-value="isLatestOnly"
            :disabled="!!packageFilter.version"
            label="Latest run of each pipeline only"
            color="primary"
            density="compact"
            hide-details
            inset
            class="reports-heading__switch"
            @update:model-value="setLatestOnly"
          ></v-switch>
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
    PipelineSCMFilter,
  },
  data: () => ({
    isFilterLoaded: false,
    isReportsLoaded: false,
    isLoading: true,
    filter: {},
    packagePurl: '',
    packageVersion: '',
    latestParam: false,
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
    // isLatestOnly keeps the latest run of each pipeline. A version filter needs it: the
    // inventory only knows what each pipeline handles now.
    isLatestOnly() {
      return this.latestParam || !!this.packageFilter.version
    },
    // reportsFilter is the filter the list reads: the scm filter's, plus the package, plus
    // latest only when on, since false would override what a version needs.
    reportsFilter() {
      const filter = this.packageFilter.purl ? { ...this.filter, ...this.packageFilter } : { ...this.filter }
      if (this.latestParam) {
        filter.latest = true
      }
      return filter
    },
  },

  watch: {
    isFilterLoaded: function() {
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
    // The switch is kept in the URL, as the filter is, so a link shows the same list.
    '$route.query.latest': {
      handler(value) {
        this.latestParam = value === 'true'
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
      // A new filter reloads the list.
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
      this.isReportsLoaded = false;
    },
    setLatestOnly: function(value) {
      const query = { ...this.$route.query }
      if (value) {
        query.latest = 'true'
      } else {
        delete query.latest
      }
      this.$router.replace({ query }).catch(() => {})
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
    isAllComponentsLoaded: function() {
      // A version the API refuses searches nothing: there is nothing to wait for.
      if (this.isFilterLoaded && this.versionError) {
        return true
      }
      if (this.isFilterLoaded && this.isReportsLoaded) {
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

.reports-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 16px;
}

.reports-heading__switch {
  flex: none;
}
</style>
