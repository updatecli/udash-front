<template>
    <v-container class="pa-0">
        <LoadError
            v-if="loadError && !hasLoadedData"
            title="Git repositories could not be loaded"
            :message="loadError"
            :retrying="isFetching"
            @retry="retryLoad"
        />

        <!-- The summary groups pipelines by repository, so the ones targeting none have
             no card here: their reports list them, under the same filter. -->
        <p
            v-if="includesNoRepository"
            class="text-body-medium text-medium-emphasis mb-4"
            role="status"
        >
            Pipelines without a Git repository have no summary here.
            <router-link :to="reportsUnderFilter">See their reports</router-link>.
        </p>

        <v-row v-if="isNoData() && !isOnlyNoRepository" class="text-center pa-12">
          <v-col>
            <div class="empty-state">
              <v-icon size="96" class="text-medium-emphasis" aria-hidden="true">mdi-alert-decagram-outline</v-icon>
              <p class="text-headline-small mt-6 mb-2 font-weight-medium" role="status">No pipeline reports match this filter</p>
              <p class="text-medium-emphasis mb-0">Widen the date range or clear the advanced filter.</p>
            </div>
          </v-col>
        </v-row>
        <!-- SCM Cards Layout -->
        <v-row v-if="!isNoData() || isEmptiedByToggle" class="mb-2">
            <v-col cols="12" class="text-right">
                <v-btn
                    v-if="!hideRepositoryTitle"
                    size="small"
                    variant="outlined"
                    class="mr-2"
                    @click="toggleAllRepos"
                >
                    {{ areAllReposCollapsed() ? 'Expand all repositories' : 'Collapse all repositories' }}
                </v-btn>
                <v-btn
                    v-if="hasEmptyEntries && !hideEmptyBranches"
                    size="small"
                    variant="outlined"
                    @click="toggleHideEmpty"
                >
                    {{ hideEmpty ? 'Show empty branches' : 'Hide empty branches' }}
                </v-btn>
            </v-col>
        </v-row>

        <v-row v-if="!isNoData()">
            <v-col
                v-for="(scmData, url) in displayedData"
                :key="url"
                cols="12"
                md="12"
                lg="12"
                class="mb-4"
            >
                <v-card
                    flat
                    variant="flat"
                    class="h-100"
                >
                    <v-card-text class="pa-0">
                        <v-row no-gutters class="repo-split-row">
                            <v-col
                                v-if="!hideRepositoryTitle"
                                cols="12"
                                :md="isRepoCollapsed(url) ? 12 : 3"
                                class="repo-side"
                                :class="{ 'repo-side--collapsed': isRepoCollapsed(url) }"
                            >
                                <!-- The rollup stays visible when the branches are hidden, so a
                                     collapsed repository still says whether it needs a human. -->
                                <div class="repo-summary">
                                    <div class="repo-summary__title d-flex align-center">
                                        <v-icon class="mr-2" aria-hidden="true">{{ getGitIcon(url) }}</v-icon>
                                        <span class="text-truncate repo-title" :title="sanitizeURL(url)">{{ sanitizeURL(url) }}</span>
                                    </div>

                                    <div class="repo-rollup text-body-medium">
                                        <template v-if="repoNeedsAttention(scmData)">
                                            <span v-if="repoRollup(scmData).failed" class="text-error">✗ {{ repoRollup(scmData).failed }} failed</span>
                                            <span v-if="repoRollup(scmData).changed" class="text-warning">⚠ {{ repoRollup(scmData).changed }} changed</span>
                                            <span v-if="repoRollup(scmData).waiting" class="text-result-waiting">
                                                {{ repoRollup(scmData).waiting }} {{ getActionShortLabel(url) }}{{ repoRollup(scmData).waiting === 1 ? '' : 's' }} waiting
                                            </span>
                                        </template>
                                        <!-- A ✔ needs a pipeline that confirmed there was nothing to
                                             change. Skipped runs and silence prove nothing. -->
                                        <span v-else-if="repoRollup(scmData).success" class="text-medium-emphasis">✔ Up to date</span>
                                        <span v-else-if="repoRollup(scmData).skipped" class="text-result-skipped">- {{ repoRollup(scmData).skipped }} skipped</span>
                                        <span v-else-if="repoRollup(scmData).total" class="text-result-unknown">? {{ repoRollup(scmData).total }} without a result</span>
                                        <span v-else class="text-medium-emphasis">No reports in this period</span>
                                    </div>

                                    <div class="d-flex align-center ga-2">
                                        <span class="text-body-small text-medium-emphasis">
                                            {{ getBranchEntries(scmData).length }} {{ getBranchEntries(scmData).length === 1 ? 'branch' : 'branches' }}
                                        </span>
                                        <v-btn
                                            variant="text"
                                            size="small"
                                            :aria-expanded="String(!isRepoCollapsed(url))"
                                            :aria-label="`${isRepoCollapsed(url) ? 'Show' : 'Hide'} branches of ${sanitizeURL(url)}`"
                                            @click="toggleRepo(url)"
                                        >
                                            {{ isRepoCollapsed(url) ? 'Show branches' : 'Hide branches' }}
                                        </v-btn>
                                    </div>
                                </div>
                            </v-col>

                            <v-col
                                v-if="!isRepoCollapsed(url)"
                                cols="12"
                                :md="hideRepositoryTitle ? 12 : 9"
                                class="branch-side"
                            >
                                <div>
                                    <div
                                        v-for="([branch, branchData], index) in getVisibleBranchEntries(url, scmData)"
                                        :key="branch"
                                        class="branch-item"
                                    >
                                        <router-link
                                            v-if="!hideButton"
                                            :to="`/pipeline/reports?scmid=${branchData.id}`"
                                            style="text-decoration: none; color: inherit;"
                                        >
                                            <div class="clickable-branch">
                                                <div class="d-flex align-center pa-4">

                                                    <div class="branch-info flex-grow-1">
                                                        <v-row>
                                                            <v-col>
                                                                <div class="d-flex align-center mb-2">
                                                                    <v-icon
                                                                        size="small"
                                                                        class="mr-2 text-medium-emphasis"
                                                                        aria-hidden="true"
                                                                    >
                                                                        mdi-source-branch
                                                                    </v-icon>
                                                                    <div class="flex-grow-1">
                                                                        <div class="font-weight-medium">{{ branch }}</div>
                                                                        <div class="text-body-small text-medium-emphasis">
                                                                            {{ branchData.total_result || 0 }} {{ (branchData.total_result || 0) === 1 ? 'pipeline' : 'pipelines' }}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </v-col>
                                                        </v-row>
                                                        <v-row>
                                                            <v-col>
                                                                <div class="status-summary">
                                                                    <v-chip
                                                                        v-for="(count, status) in branchData.total_result_by_type"
                                                                        :key="status"
                                                                        :color="getStatusColor(status)"
                                                                        size="small"
                                                                        class="status-chip"
                                                                    >
                                                                        <span class="status-chip-status" aria-hidden="true">{{ status }}</span>
                                                                        <span class="d-sr-only">{{ getResultName(status) }}</span>
                                                                        <span class="status-chip-value">{{ getStatusPercentage(count, branchData.total_result) }}</span>
                                                                    </v-chip>
                                                                </div>

                                                                <div
                                                                    v-if="getTotalActionURL(url, branch) > 0"
                                                                    class="status-summary mt-1"
                                                                >
                                                                    <v-tooltip
                                                                        v-if="(branchData.total_result || 0) > 0"
                                                                        location="top"
                                                                    >
                                                                        <template #activator="{ props }">
                                                                            <v-chip
                                                                                v-bind="props"
                                                                                :color="getOpenActionCount(url, branch) > 0 ? 'warning' : 'success'"
                                                                                :variant="getOpenActionCount(url, branch) > 0 ? 'tonal' : 'outlined'"
                                                                                size="small"
                                                                                class="status-chip attention-chip"
                                                                            >
                                                                                <v-icon size="x-small" class="mr-1">
                                                                                    {{ getOpenActionCount(url, branch) > 0 ? getActionIcon(url) : 'mdi-check-circle-outline' }}
                                                                                </v-icon>
                                                                                <span class="status-chip-status">{{ getOpenActionCount(url, branch) > 0 ? `Open ${getActionShortLabel(url)}` : `No open ${getActionShortLabel(url)}` }}</span>
                                                                                <span v-if="getOpenActionCount(url,branch) !== 0" class="status-chip-value">{{ getOpenActionCount(url, branch) }}</span>
                                                                            </v-chip>
                                                                        </template>
                                                                        <span>{{ getActionTooltip(url, branch) }}</span>
                                                                    </v-tooltip>
                                                                </div>
                                                            </v-col>
                                                        </v-row>
                                                    </div>

                                                    <div class="chart-container" v-if="hasDoughnutData(url, branch)">
                                                        <SCMDoughnut
                                                            :chartData="getDoughnutData(url, branch)"
                                                            :chartOptions="doughnutOptionsFor(url, branch, branchData)"
                                                            :label="doughnutLabel(branch, branchData)"
                                                            :centerText="branchData.total_result"
                                                            size="small"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                        </router-link>

                                        <div v-else class="non-clickable-branch">
                                            <div class="d-flex align-center pa-4">
                                                <v-row>
                                                    <v-col>
                                                        <div class="branch-info flex-grow-1">
                                                            <div class="d-flex align-center mb-2">
                                                                <v-icon
                                                                    size="small"
                                                                    class="mr-2"
                                                                >
                                                                    mdi-source-branch
                                                                </v-icon>
                                                                <div class="flex-grow-1">
                                                                    <div class="font-weight-medium">{{ branch }}</div>
                                                                    <div class="text-body-small text-medium-emphasis">
                                                                        {{ branchData.total_result || 0 }} {{ (branchData.total_result || 0) === 1 ? 'pipeline' : 'pipelines' }}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            <div class="status-summary">
                                                                <v-chip
                                                                    v-for="(count, status) in branchData.total_result_by_type"
                                                                    :key="status"
                                                                    :color="getStatusColor(status)"
                                                                    size="small"
                                                                    class="status-chip"
                                                                    :link="isFilterableResult(status)"
                                                                    :aria-label="isFilterableResult(status) ? `${getResultName(status)} ${getStatusPercentage(count, branchData.total_result)}, filter reports by this result` : undefined"
                                                                    @click="isFilterableResult(status) && selectResult(status, branchData.id)"
                                                                >
                                                                    <span class="status-chip-status" aria-hidden="true">{{ status }}</span>
                                                                    <span class="d-sr-only">{{ getResultName(status) }}</span>
                                                                    <span class="status-chip-value">{{ getStatusPercentage(count, branchData.total_result) }}</span>
                                                                </v-chip>
                                                            </div>
                                                            <div
                                                                v-if="getTotalActionURL(url, branch) > 0"
                                                                class="status-summary mt-1"
                                                            >

                                                                <v-tooltip
                                                                    location="top"
                                                                >
                                                                    <template #activator="{ props }">
                                                                        <v-chip
                                                                            v-bind="props"
                                                                            :color="getOpenActionCount(url, branch) > 0 ? 'warning' : 'success'"
                                                                            :variant="getOpenActionCount(url, branch) > 0 ? 'tonal' : 'outlined'"
                                                                            size="small"
                                                                            class="status-chip attention-chip"
                                                                        >
                                                                            <v-icon size="x-small" class="mr-1">
                                                                                {{ getOpenActionCount(url, branch) > 0 ? getActionIcon(url) : 'mdi-check-circle-outline' }}
                                                                            </v-icon>
                                                                            <span class="status-chip-status">{{ getOpenActionCount(url, branch) > 0 ? `Open ${getActionShortLabel(url)}` : `No open ${getActionShortLabel(url)}` }}</span>
                                                                            <span class="status-chip-value">{{ getOpenActionCount(url, branch) }}</span>
                                                                        </v-chip>
                                                                    </template>
                                                                    <span>{{ getActionTooltip(url, branch) }}</span>
                                                                </v-tooltip>
                                                            </div>
                                                        </div>
                                                    </v-col>
                                                    <v-col>
                                                        <div class="chart-container" v-if="hasDoughnutData(url, branch)">
                                                            <SCMDoughnut
                                                                :chartData="getDoughnutData(url, branch)"
                                                                :chartOptions="doughnutOptionsFor(url, branch, branchData)"
                                                            :label="doughnutLabel(branch, branchData)"
                                                                :centerText="branchData.total_result"
                                                                size="small"
                                                            />
                                                        </div>
                                                    </v-col>
                                                </v-row>
                                            </div>
                                        </div>

                                        <!-- Reports received on this branch. It sits
                                             outside the link above so hovering the bars
                                             does not look like navigation. It only mounts
                                             once a repository is expanded, so a collapsed
                                             page costs nothing.

                                             It uses the filter's window, and the bucket
                                             size comes from that window, so the last day
                                             shows as hourly bars. Every card shares the
                                             same window, so the branches can be compared.
                                             With no range set, it shows the full
                                             history.

                                             It shows no report counts: those count every
                                             run, next to a doughnut counting the latest
                                             result of each pipeline, and the two read as
                                             a contradiction. The tooltip still has them. -->
                                        <v-lazy v-if="showActivity" class="branch-activity px-4 pb-2" min-height="44">
                                            <ActivityChart
                                                mode="volume"
                                                granularity="auto"
                                                height="44px"
                                                compact
                                                :show-stats="false"
                                                :start-time="filter.startTime || ''"
                                                :end-time="filter.endTime || ''"
                                                :days="maxHistoryDays"
                                                :scmid="branchData.id"
                                                :purl="filter.purl || ''"
                                                :labels="filter.labels"
                                                :results="filter.results"
                                                :open-action="filter.openAction ?? null"
                                            />
                                        </v-lazy>

                                        <v-divider
                                            v-if="index < getVisibleBranchEntries(url, scmData).length - 1"
                                        ></v-divider>
                                    </div>

                                    <div
                                        v-if="hasMoreRepoBranches(url, scmData)"
                                        class="pa-3 text-center"
                                    >
                                        <v-btn
                                            size="small"
                                            variant="outlined"
                                            @click="loadMoreBranches(url)"
                                        >
                                            Show more branches
                                        </v-btn>
                                    </div>
                                </div>
                            </v-col>
                        </v-row>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>

        <!-- Loading and Pagination Controls -->
        <v-row v-if="hasMoreData" justify="center">
            <v-col cols="12" md="6">
                <v-card variant="flat" class="text-center" color="background">
                    <v-card-text>
                        <div class="mb-3">
                            <v-chip variant="outlined" size="small">
                                {{ loadedScmBranchCount }} of {{ totalScmCount }} {{ scmLabel }}
                            </v-chip>
                        </div>

                        <p v-if="isLoadedPageAllEmpty" class="text-body-medium text-medium-emphasis mb-3">
                            None of the branches loaded so far has a report matching this filter.
                        </p>

                        <v-progress-linear
                            :model-value="progressPercentage"
                            height="6"
                            rounded
                            class="mb-3"
                        ></v-progress-linear>

                        <LoadError
                            v-if="loadError && hasLoadedData"
                            compact
                            class="mb-3 text-start"
                            :message="loadError"
                            :retrying="isFetching"
                            @retry="loadMoreData"
                        />

                        <v-btn
                            v-else-if="hasMoreData && !isLoading"
                            variant="outlined"
                            @click="loadMoreData"
                            :loading="isLoading"
                        >
                            Load more
                        </v-btn>
                    </v-card-text>
                </v-card>
            </v-col>
        </v-row>
    </v-container>
</template>

<script>

import {
  Chart as ChartJS,
  RadialLinearScale,
  ArcElement,
  Tooltip,
  Legend
} from 'chart.js'

import router from '../../router'

import SCMDoughnut from './_scmDoughnut.vue'
import ActivityChart from '../pipeline/activityChart.vue'
import LoadError from '../LoadError.vue'

import { apiFetch, describeLoadError } from '@/composables/api';
import { getPipelineResultText, PIPELINE_RESULT_VALUES } from '@/composables/status';
import { extractGitURLInfo } from '@/composables/git';
import { getMaxHistoryDays } from '@/composables/runtime';
import { encodeFilterState, decodeFilterState, filterRequestBody } from '@/composables/filter';
import { NO_REPOSITORY, sanitizeRepositories, sanitizeScmIds } from '@/composables/scm';

ChartJS.register(RadialLinearScale, ArcElement, Tooltip, Legend)

const EMPTY_DONUT_DATA = Object.freeze({ labels: [], datasets: [] });

// DOUGHNUT_SEGMENTS ties every slice to the pipeline result it counts, so the chart
// and the click handler always agree. The last slice has no result: it counts anything
// Updatecli did not report as a result, so there is nothing to filter on and clicking
// it does nothing.
//
// The labels come from PIPELINE_RESULTS, not getStatusText. At pipeline level "⚠"
// means Updatecli changed something, and "Warning" suggests something went wrong.
//
// Success is split in two, matching RESULT_SERIES in activityChart.vue. A pipeline with
// nothing to change reports a success even when the change is already waiting in an
// unmerged pull request. Those are the ones worth looking at, and without the split they
// look the same as the branches that are up to date.
const DOUGHNUT_SEGMENTS = Object.freeze([
    { result: '✔', openAction: true, label: '✔ Waiting to be merged', color: 'result-waiting' },
    { result: '✔', openAction: false, label: '✔ Success', color: 'success' },
    { result: '⚠', label: '⚠ Changed', color: 'warning' },
    { result: '✗', label: '✗ Failed', color: 'error' },
    { result: '-', label: '- Skipped', color: 'result-skipped' },
    { result: null, label: '? Unknown', color: 'result-unknown' },
]);

export default {
    components: {
        SCMDoughnut,
        ActivityChart,
        LoadError,
    },
    name: "SCMDashboard",
    props: {
        filter: {
            type: Object,
            default: () => ({})
        },
        hideButton: {
            type: Boolean,
            default: false
        },
        fullWidth: {
            type: Boolean,
            default: false
        },
        hideRepositoryTitle: {
            type: Boolean,
            default: false
        },
        // showActivity draws the activity strip under each branch. Each strip is its own
        // request, refreshed every minute, so a page listing every repository can turn
        // it off.
        showActivity: {
            type: Boolean,
            default: true
        },
        // startCollapsed shows each repository as its rollup only, until it is expanded.
        // Without it, the repositories needing attention start expanded. Either way the
        // expanded state lasts as long as the page: nothing is saved in the browser.
        startCollapsed: {
            type: Boolean,
            default: false
        },
        // hideEmptyBranches always leaves out the branches, and the repositories, with
        // no report matching the filter, and drops the button that would show them.
        hideEmptyBranches: {
            type: Boolean,
            default: false
        }
    },
    data: () => ({
        data: {},
        doughnutData: {},
        doughnutOptions: {
            responsive: true,
        },
        miniDoughnutOptions: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    enabled: true
                }
            }
        },
        currentPage: 0,
        itemsPerPage: 25,
        totalCount: 0,
        isLoading: false,
        hasMoreData: true,
        loadedPages: new Set(),
        isFetching: false,
        currentRequestId: 0,
        hasSearched: false,
        loadError: null,
        // null lets each repository decide: only the ones with nothing to act on start
        // collapsed. Expand all / collapse all set it explicitly.
        collapseAllByDefault: null,
        collapsedRepositories: {},
        visibleBranchesByRepo: {},
        initialBranchPageSize: 10,
        hideEmpty: false,
    }),

    computed: {
        // The per-branch activity strips span whatever history this instance is
        // configured to serve, so they narrow along with MAX_HISTORY_DAYS.
        maxHistoryDays() {
            return getMaxHistoryDays();
        },

        loadedScmBranchCount() {
            return this.countLoadedScmBranches(this.data);
        },

        totalScmCount() {
            return Number(this.totalCount) || 0;
        },

        scmLabel() {
            return this.totalScmCount === 1 ? 'branch' : 'branches';
        },

        progressPercentage() {
            if (this.totalScmCount <= 0) {
                return 0;
            }

            return Math.min(100, Math.round((this.loadedScmBranchCount / this.totalScmCount) * 100));
        },

        // Repositories needing a human come first: failures, then pull requests waiting to
        // be merged, then applied changes. The rest keep the API's order.
        displayedData() {
            let entries = Object.entries(this.data);

            if (this.isHidingEmpty) {
                entries = entries.filter(([, scmData]) => this.repoRollup(scmData).total > 0);
            }

            const rank = ([, scmData]) => {
                const { failed, waiting, changed } = this.repoRollup(scmData);
                return [failed, waiting, changed];
            };

            entries = entries
                .map((entry, index) => ({ entry, index, rank: rank(entry) }))
                .sort((a, b) => {
                    for (let i = 0; i < a.rank.length; i += 1) {
                        if (a.rank[i] !== b.rank[i]) return b.rank[i] - a.rank[i];
                    }
                    return a.index - b.index;
                })
                .map(({ entry }) => entry);

            return Object.fromEntries(entries);
        },

        // isEmptiedByToggle tells the reader's own "Hide empty branches" left nothing to
        // show, rather than the filter or the page: its button must stay to undo it.
        isEmptiedByToggle() {
            return this.hideEmpty && !this.hideEmptyBranches && this.totalCount > 0 && this.isNoData();
        },

        isHidingEmpty() {
            return this.hideEmptyBranches || this.hideEmpty;
        },

        // Every repository loaded so far is hidden as empty, while more can be loaded.
        isLoadedPageAllEmpty() {
            return this.isHidingEmpty && this.hasLoadedData && Object.keys(this.displayedData).length === 0;
        },

        // reportsUnderFilter opens the reports page with the filter of this one: both
        // keep it in the same URL parameter.
        reportsUnderFilter() {
            const filter = router.currentRoute.value.query.filter;
            return { path: '/pipeline/reports', query: filter ? { filter } : {} };
        },

        // includesNoRepository tells the filter keeps the pipelines targeting no Git
        // repository, alone or with some repositories.
        includesNoRepository() {
            return sanitizeScmIds(this.filter?.scmids).includes(NO_REPOSITORY);
        },

        // isOnlyNoRepository tells nothing in the filter has a card here: no repository,
        // no branch, only the pipelines targeting none.
        isOnlyNoRepository() {
            const others = sanitizeScmIds(this.filter?.scmids).filter((id) => id !== NO_REPOSITORY);
            return this.includesNoRepository && others.length === 0
                && sanitizeRepositories(this.filter?.repositories).length === 0 && !this.filter?.scmid;
        },

        hasLoadedData() {
            return Object.keys(this.data).length > 0;
        },

        hasEmptyEntries() {
            return Object.values(this.data).some(scmData =>
                Object.values(scmData).some(branch => (Number(branch?.total_result) || 0) === 0)
            );
        },
    },

    watch: {
        filter: {
            deep: true,
            async handler() {
                this.resetPagination();
                await this.loadNextPage();
            },
        },
    },

    methods: {
        isNoData() {
            if (!this.hasSearched || this.isLoading || this.loadError) {
                return false;
            }
            // With empty branches hidden, a filter can leave nothing to show from a
            // non-zero count.
            return this.totalCount == 0 || (this.isLoadedPageAllEmpty && !this.hasMoreData);
        },

        async retryLoad() {
            this.resetPagination();
            await this.loadNextPage();
        },

        isFilterableResult(status) {
            return PIPELINE_RESULT_VALUES.includes(status);
        },

        getResultName(status) {
            return getPipelineResultText(status);
        },

        resetPagination() {
            this.currentRequestId += 1;
            this.isFetching = false;
            this.currentPage = 0;
            this.totalCount = 0;
            this.hasMoreData = true;
            this.loadedPages.clear();
            this.data = {};
            this.doughnutData = {};
            this.hasSearched = true;
            this.loadError = null;
            this.visibleBranchesByRepo = {};
        },

        countLoadedScmBranches(allScmData) {
            return Object.values(allScmData || {}).reduce((total, scmData) => {
                if (!scmData || typeof scmData !== 'object') {
                    return total;
                }

                return total + Object.keys(scmData).length;
            }, 0);
        },

        getBranchEntries(scmData) {
            if (!scmData || typeof scmData !== 'object') {
                return [];
            }

            const entries = Object.entries(scmData).sort((a, b) => {
                const totalA = Number(a?.[1]?.total_result) || 0;
                const totalB = Number(b?.[1]?.total_result) || 0;
                return totalB - totalA;
            });

            if (!this.isHidingEmpty) return entries;
            return entries.filter(([, branchData]) => (Number(branchData?.total_result) || 0) > 0);
        },

        isRepoCollapsed(url) {
            if (this.hideRepositoryTitle) {
                return false;
            }

            if (Object.prototype.hasOwnProperty.call(this.collapsedRepositories, url)) {
                return this.collapsedRepositories[url];
            }

            if (typeof this.collapseAllByDefault === 'boolean') {
                return this.collapseAllByDefault;
            }

            if (this.startCollapsed) {
                return true;
            }

            return !this.repoNeedsAttention(this.data?.[url] || {});
        },

        // repoRollup totals a repository's branches: failed and changed pipelines, and
        // pull requests still waiting to be merged.
        repoRollup(scmData) {
            const rollup = { failed: 0, changed: 0, waiting: 0, success: 0, skipped: 0, total: 0 };

            Object.values(scmData || {}).forEach((branch) => {
                const byType = branch?.total_result_by_type || {};
                rollup.failed += Number(byType['✗']) || 0;
                rollup.changed += Number(byType['⚠']) || 0;
                rollup.waiting += Number(branch?.total_action_urls) || 0;
                rollup.success += Number(byType['✔']) || 0;
                rollup.skipped += Number(byType['-']) || 0;
                rollup.total += Number(branch?.total_result) || 0;
            });

            return rollup;
        },

        repoNeedsAttention(scmData) {
            const { failed, changed, waiting } = this.repoRollup(scmData);
            return failed + changed + waiting > 0;
        },

        toggleRepo(url) {
            this.collapsedRepositories = {
                ...this.collapsedRepositories,
                [url]: !this.isRepoCollapsed(url),
            };

            if (!this.visibleBranchesByRepo[url]) {
                this.visibleBranchesByRepo[url] = this.initialBranchPageSize;
            }

        },

        areAllReposCollapsed() {
            const urls = Object.keys(this.data || {});
            if (urls.length === 0) {
                return true;
            }

            return urls.every((url) => this.isRepoCollapsed(url));
        },

        toggleAllRepos() {
            const collapseAll = !this.areAllReposCollapsed();
            const collapsedRepositories = { ...this.collapsedRepositories };

            this.collapseAllByDefault = collapseAll;

            Object.keys(this.data || {}).forEach((url) => {
                collapsedRepositories[url] = collapseAll;

                if (!this.visibleBranchesByRepo[url]) {
                    this.visibleBranchesByRepo[url] = this.initialBranchPageSize;
                }
            });

            this.collapsedRepositories = collapsedRepositories;
        },

        toggleHideEmpty() {
            this.hideEmpty = !this.hideEmpty;
        },

        visibleBranchCount(url) {
            return this.visibleBranchesByRepo[url] || this.initialBranchPageSize;
        },

        getVisibleBranchEntries(url, scmData) {
            const entries = this.getBranchEntries(scmData);

            if (this.isRepoCollapsed(url)) {
                return [];
            }

            return entries.slice(0, this.visibleBranchCount(url));
        },

        hasMoreRepoBranches(url, scmData) {
            return this.getBranchEntries(scmData).length > this.visibleBranchCount(url);
        },

        loadMoreBranches(url) {
            this.visibleBranchesByRepo[url] = this.visibleBranchCount(url) + this.initialBranchPageSize;
        },

        isFullWidth() {
            return this.fullWidth;
        },

        defaultLgCol() {
            return this.isFullWidth() ? 12 : 4;
        },

        defaultMgCol() {
            return this.isFullWidth() ? 12 : 6;
        },

        async loadNextPage() {
            if (!this.hasMoreData || this.isFetching) {
                return;
            }

            await this.getSummaryData(this.currentPage + 1, false);
        },

        async getSummaryData(page= 1 , reset = false) {
            // Avoid duplicate requests for the same page
            if ((this.loadedPages.has(page) && !reset) || this.isFetching) {
                return;
            }

            const requestId = this.currentRequestId;
            this.isFetching = true;
            this.isLoading= true;
            this.loadError = null;
            this.$emit('loaded', false)

            try {
                const restrictedSCM = router.currentRoute.value.query.filter?.scmid;

                const requestBody = {
                    summary: true,
                    limit: this.itemsPerPage,
                    page,
                };

                // Add SCM ID filter if provided
                if (restrictedSCM) {
                    requestBody.scmid = restrictedSCM;
                } else if (this.filter?.scmid && this.filter?.scmid !== '') {
                    requestBody.scmid = this.filter.scmid;
                }

                Object.assign(requestBody, filterRequestBody(this.filter));

                // The scm search groups by repository and refuses "none": the pipelines
                // targeting no repository have no card, so it only asks for the rest, and
                // nothing when there is no rest.
                if (requestBody.scmids) {
                    requestBody.scmids = requestBody.scmids.filter((id) => id !== NO_REPOSITORY);
                    if (requestBody.scmids.length === 0) {
                        delete requestBody.scmids;
                    }
                }
                if (this.isOnlyNoRepository) {
                    this.hasMoreData = false;
                    this.isFetching = false;
                    this.isLoading = false;
                    this.$emit('loaded', true);
                    return;
                }

                // Tri-state: an unset filter must be left out of the body. Sending false
                // would drop every pipeline with an open pull request.
                if (typeof this.filter?.openAction === 'boolean') {
                    requestBody.open_action = this.filter.openAction;
                }

                const responseData = await apiFetch('/pipeline/scms/search', {
                    method: 'POST',
                    body: requestBody,
                });

                // Discard stale results if the filter changed while fetching
                if (requestId !== this.currentRequestId) return;

                // Handle different response structures
                const scmData = responseData.data || responseData.scms || responseData;
                const totalCount = responseData.total_count || 0;
                
                // Update total count
                this.totalCount = totalCount;

                if (reset) {
                    // Reset data for new search
                    this.data = scmData;
                    this.doughnutData = {};
                } else {
                    // Merge new data with existing data
                    this.data = { ...this.data, ...scmData };
                }

                // Mark this page as loaded and advance the page cursor
                this.loadedPages.add(page);
                this.currentPage = page;

                // Check if there's more data to load
                this.hasMoreData = this.countLoadedScmBranches(this.data) < this.totalCount;

                // Update doughnut chart data only for the newly loaded items
                this.updateDoughnutDataForScmData(scmData);

            } catch (error) {
                if (requestId === this.currentRequestId) {
                    console.error('Error fetching summary data:', error);
                    this.loadError = describeLoadError(error, 'the Git repositories');
                }
            } finally {
                if (requestId === this.currentRequestId) {
                    this.isFetching = false;
                    this.isLoading = false;
                    this.$emit('loaded', true);
                }
            }
        },

        async loadMoreData() {
            if (this.hasMoreData && !this.isLoading && !this.isFetching) {
                await this.loadNextPage();
            }
        },



        resetFilter: function() {
            this.$emit('update-filter', '');
        },

        sanitizeURL: function(url) {
            if (url === undefined) {
                return "";
            }

            url = url.replace(/https?:\/\//, '');
            url = url.replace(/http?:\/\//, '');
            url = url.replace(/github.com\//, '');
            url = url.replace(/gitlab.com\//, '');
            url = url.replace(/\/$/, '');
            url = url.replace(/\.git$/, '');

            return url;
        },

        getGitIcon: function(url) {
            url = url.replace(/https?:\/\//, '');
            url = url.replace(/http?:\/\//, '');

            if (url.startsWith('github.com')) {
                return 'mdi-github';
            } else if (url.startsWith('gitlab.com')) {
                return 'mdi-gitlab';
            } else if (url.startsWith('bitbucket.org')) {
                return 'mdi-bitbucket';
            } else {
                return 'mdi-git';
            }

        },

        getDoughnutData(url, branch) {
                    if (!url || !branch) return EMPTY_DONUT_DATA;
                    const d = this.doughnutData?.[url]?.[branch];

                    if (!d || !Array.isArray(d.labels) || !Array.isArray(d.datasets)) {
                        return EMPTY_DONUT_DATA;
                    }

                    // Segments carry theme colour names; resolve them per theme, cached so
                    // the chart only redraws when the data or the theme changes.
                    const theme = this.$vuetify.theme.current;
                    let themed = this.themedDoughnutCache.get(d);
                    if (!themed || themed.theme !== theme) {
                        themed = {
                            theme,
                            data: {
                                ...d,
                                datasets: d.datasets.map((dataset) => ({
                                    ...dataset,
                                    backgroundColor: dataset.backgroundColor.map((name) => theme.colors[name]),
                                    borderColor: theme.colors.surface,
                                })),
                            },
                        };
                        this.themedDoughnutCache.set(d, themed);
                    }

                    return themed.data;
        },

        hasDoughnutData(url, branch) {
          const d = this.getDoughnutData(url, branch);
          return Array.isArray(d.datasets) && d.datasets.length > 0;
        },

        getTotalActionURL(url,branch) {
            if (!url || !branch) return 0;
            const d = this.data?.[url]?.[branch];
            return Number(d?.total_action_urls) || 0;
        },

        getActionProvider(url) {
            const gitInfo = extractGitURLInfo(url || '');
            return gitInfo?.provider || 'unknown';
        },

        getActionShortLabel(url) {
            return this.getActionProvider(url) === 'gitlab' ? 'MR' : 'PR';
        },

        getActionIcon(url) {
            return this.getActionProvider(url) === 'gitlab' ? 'mdi-source-merge' : 'mdi-source-pull';
        },

        getOpenActionCount(url, branch) {
            return this.getTotalActionURL(url, branch);
        },

        getActionTooltip(url, branch) {
            const count = this.getOpenActionCount(url, branch);
            const shortLabel = this.getActionShortLabel(url);

            if (count > 0) {
                return count === 1
                    ? `1 open ${shortLabel} needs attention`
                    : `${count} open ${shortLabel}s need attention`;
            }

            return `No open ${shortLabel}s`;
        },

        buildDoughnutData(branchData) {
            if (!branchData || branchData.total_result === undefined) {
                return EMPTY_DONUT_DATA;
            }

            const resultsByType = branchData.total_result_by_type || {};
            // total_open_action_by_result is a breakdown of total_result_by_type, not an
            // extra count. A split result contributes to both of its segments, and the
            // doughnut still adds up to total_result.
            const openActionsByType = branchData.total_open_action_by_result || {};
            const counts = DOUGHNUT_SEGMENTS.map(() => 0);

            for (let result in resultsByType) {
                const open = openActionsByType[result] || 0;

                const openIndex = DOUGHNUT_SEGMENTS.findIndex(
                    (segment) => segment.result === result && segment.openAction === true);
                const index = DOUGHNUT_SEGMENTS.findIndex(
                    (segment) => segment.result === result && segment.openAction !== true);

                if (openIndex !== -1) {
                    counts[openIndex] += open;
                }

                // Anything that is not an Updatecli result goes into the last segment,
                // which has no result and does not filter. A result without a split
                // segment keeps its whole count, so an open action on it is counted but
                // not shown separately.
                counts[index === -1 ? DOUGHNUT_SEGMENTS.length - 1 : index] +=
                    openIndex === -1 ? resultsByType[result] : resultsByType[result] - open;
            }

            return {
                labels: DOUGHNUT_SEGMENTS.map((segment) => segment.label),
                datasets: [
                    {
                        data: counts,
                        backgroundColor: DOUGHNUT_SEGMENTS.map((segment) => segment.color),
                    }
                ]
            };
        },

        // doughnutOptionsFor gives every doughnut its own options so the click handler
        // knows which branch it belongs to. We cache them outside the reactive state. A
        // new options object on each render makes the chart reinitialise itself, and
        // writing to reactive data while rendering would loop.
        doughnutOptionsFor(url, branch, branchData) {
            const key = JSON.stringify([url, branch]);

            if (!this.doughnutOptionsCache[key]) {
                const scmID = branchData.id;

                this.doughnutOptionsCache[key] = {
                    ...this.miniDoughnutOptions,
                    onHover: (event, elements) => {
                        const target = event?.native?.target;
                        if (target) {
                            target.style.cursor = this.isFilterableSegment(elements) ? 'pointer' : 'default';
                        }
                    },
                    onClick: (event, elements) => {
                        if (!this.isFilterableSegment(elements)) {
                            return;
                        }

                        // On the dashboard the whole card links to this branch's
                        // reports, and the canvas sits inside it. Stop the click here,
                        // otherwise picking a segment also follows the link and the
                        // selected result is lost.
                        event?.native?.preventDefault();
                        event?.native?.stopPropagation();

                        const segment = DOUGHNUT_SEGMENTS[elements[0].index];
                        this.selectResult(segment.result, scmID, segment.openAction);
                    },
                };
            }

            return this.doughnutOptionsCache[key];
        },

        // isFilterableSegment checks whether a click landed on a segment for a single
        // result. The unknown segment counts everything Updatecli did not report as a
        // result, and the search API cannot filter on that.
        isFilterableSegment(elements) {
            if (!Array.isArray(elements) || elements.length === 0) {
                return false;
            }

            return !!DOUGHNUT_SEGMENTS[elements[0].index]?.result;
        },

        // openAction is undefined for segments that count a whole result, and true or
        // false for the two halves of a split one. The halves need both values so the
        // reader lands on the same pipelines the slice counted.
        selectResult(result, scmID, openAction) {
            if (this.hideButton) {
                // The reports for this branch are already on screen, so we narrow the
                // filter in place. Navigating would lose the reader's position on the
                // page.
                this.$emit('toggle-result', result, openAction);
                return;
            }

            // The card already links to this branch's reports, so a segment click goes
            // to the same page with the result added. The current filter comes along
            // too, keeping the date range and labels the reader had set here.
            const query = { ...router.currentRoute.value.query, scmid: scmID };
            const state = decodeFilterState(query.filter) || {};

            state.selectedResults = [result];
            // An unsplit slice counted every pipeline with that result, so an open
            // action filter carried over from the current page must not narrow it.
            if (openAction === undefined) {
                delete state.selectedOpenAction;
            } else {
                state.selectedOpenAction = openAction ? 'open' : 'none';
            }
            query.filter = encodeFilterState(state);

            router.push({ path: '/pipeline/reports', query }).catch(() => {});
        },

        updateDoughnutDataForScmData(scmData) {
            if (!scmData || typeof scmData !== 'object') {
                return;
            }

            for (let url in scmData) {
                if (!this.doughnutData[url]) {
                    this.doughnutData[url] = {};
                }

                const branches = scmData[url] || {};
                for (let branch in branches) {
                    this.doughnutData[url][branch] = this.buildDoughnutData(branches[branch]);
                }
            }
        },

        getStatusColor(status) {
            switch(status) {
                case '✔': return 'success';
                case '⚠': return 'warning';
                case '✗': return 'error';
                case '-': return 'result-skipped';
                default: return 'result-unknown';
            }
        },

        doughnutLabel(branch, branchData) {
            // Read the counts off the chart itself so the label names the same
            // segments, split ones included.
            const counts = this.buildDoughnutData(branchData).datasets[0]?.data || [];
            const parts = DOUGHNUT_SEGMENTS
                .map((segment, index) => [segment, counts[index]])
                .filter(([, count]) => count > 0)
                .map(([segment, count]) => `${segment.label.replace(/^\S+\s/, '')} ${this.getStatusPercentage(count, branchData.total_result)}`);
            return `Results on ${branch}: ${parts.join(', ')}`;
        },

        getStatusPercentage(count, total) {
            const safeCount = Number(count) || 0;
            const safeTotal = Number(total) || 0;

            if (safeTotal <= 0) {
                return '0%';
            }

            return `${Math.round((safeCount / safeTotal) * 100)}%`;
        },
    },
    async created() {
        // Not reactive: it only holds the per-doughnut options objects, which have to
        // stay the same objects across renders.
        this.doughnutOptionsCache = {};
        this.themedDoughnutCache = new WeakMap();

        this.resetPagination();
        await this.loadNextPage();
    },

}
</script>

<style scoped>
.repo-split-row {
    min-height: 100%;
}

.repo-side {
    border-right: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.branch-side {
    min-height: 100%;
}

.repo-title {
    max-width: 100%;
    font-weight: 600;
}

.repo-summary {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 16px;
}

.repo-side--collapsed .repo-summary {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 24px;
}

.repo-side--collapsed .repo-summary__title {
    flex: 1 1 16rem;
    min-width: 0;
}

.repo-rollup {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    font-variant-numeric: tabular-nums;
}

.branch-item {
    transition: background-color 0.2s ease;
}

.branch-item:hover {
    background-color: rgba(var(--v-theme-on-surface), 0.04);
}

.chart-container {
    width: 100px;
    height: 100px;
    flex-shrink: 0;
}

/* Medium screens and up */
@media (min-width: 768px) {
    .chart-container {
        width: 150px;
        height: 150px;
    }
}

/* Large screens and up */
@media (min-width: 1024px) {
    .chart-container {
        width: 200px;
        height: 140px;
    }
}

.status-summary {
    max-width: 220px;
    margin-right: auto;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
}

.status-chip {
    margin: 0;
    width: 100%;
    justify-content: stretch;
}

.status-chip :deep(.v-chip__content) {
    width: 100%;
    display: flex;
    align-items: center;
}

.status-chip-status {
    font-weight: 600;
}

.status-chip-value {
    margin-left: auto;
    min-width: 48px;
    text-align: right;
    font-variant-numeric: tabular-nums;
}

.attention-chip :deep(.v-icon) {
    opacity: 0.9;
}

.branch-info {
    min-width: 0; /* Allows text-truncate to work in flex */
}

.repo-side--collapsed {
    border-right: 0;
}

@media (max-width: 959px) {
    .repo-side {
        border-right: 0;
        border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    }
}
</style>
