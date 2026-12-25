<template>
  <!-- Repositories, then optionally some of their branches. A repository with no branch
       picked keeps every branch; picking branches narrows that repository to them. The
       branch list only holds the branches of the picked repositories, so it stays short
       however many repositories and branches the instance knows. -->
  <v-row>
    <v-col cols="12" md="6">
      <!-- A url the list does not know, from a link or while the list failed to load,
           stays selected and marked: a filter in use is never hidden. -->
      <v-autocomplete
        :model-value="repositories"
        variant="outlined"
        label="Git repositories"
        :items="repositoryList"
        item-title="title"
        item-value="value"
        :item-props="true"
        :filter-keys="['title', 'raw.subtitle']"
        prepend-inner-icon="mdi-git"
        :rules="[atMost(MAX_REPOSITORIES, 'repositories')]"
        hint="Leave empty for every repository"
        persistent-hint
        multiple
        chips
        closable-chips
        clearable
        auto-select-first
        no-data-text="No Git repository matches"
        @update:model-value="updateRepositories"
      >
        <!-- A phone drops the host from the chip, keeping it in the tooltip and the
             list: the owner and name are what tell two chips apart there. -->
        <template #chip="{ props: chipProps, internalItem }">
          <v-chip v-bind="chipProps" size="small" :title="internalItem.title">
            <span class="filter-chip-text">{{ repositoryChip(internalItem.title) }}</span>
          </v-chip>
        </template>
      </v-autocomplete>
    </v-col>
    <v-col cols="12" md="6">
      <v-autocomplete
        :model-value="branchIds"
        variant="outlined"
        label="Branches"
        :items="branchList"
        item-title="title"
        item-value="value"
        :item-props="true"
        :filter-keys="['title', 'raw.subtitle']"
        prepend-inner-icon="mdi-source-branch"
        :rules="[atMost(branchLimit(repositories), branchLimit(repositories) < MAX_BRANCHES ? 'branches next to No Git repository' : 'branches')]"
        :disabled="realRepositories.length === 0"
        :hint="realRepositories.length === 0 ? 'Pick a repository first' : 'Leave empty for every branch. Picked branches narrow their repository'"
        persistent-hint
        multiple
        chips
        closable-chips
        clearable
        auto-select-first
        no-data-text="No branch matches"
        @update:model-value="updateBranches"
      >
        <!-- The branch, then the name of its repository: two repositories often share
             a branch name. -->
        <template #chip="{ props: chipProps, item, internalItem }">
          <v-chip
            v-bind="chipProps"
            size="small"
            :title="[internalItem.title, item?.subtitle].filter(Boolean).join(' · ')"
          >
            <span class="filter-chip-text">{{ internalItem.title }}</span>
            <span v-if="item?.subtitle" class="filter-chip-context">{{ repositoryName(item.subtitle) }}</span>
          </v-chip>
        </template>
      </v-autocomplete>
    </v-col>
  </v-row>
</template>

<script setup>
import { computed } from 'vue'
import { useDisplay } from 'vuetify'
import { MAX_BRANCHES, MAX_REPOSITORIES, NO_REPOSITORY, branchItems, branchLimit, repositoryItems } from '@/composables/scm'

const props = defineProps({
  // scms is the list /pipeline/scms returns: { ID, URL, Branch }.
  scms: {
    type: Array,
    default: () => [],
  },
  // repositories holds the picked repository urls.
  repositories: {
    type: Array,
    default: () => [],
  },
  // branches holds the picked branches: { id, repository }, the scm id and its url.
  branches: {
    type: Array,
    default: () => [],
  },
  // resolved tells the scm list is final, loaded or failed: until then a value it does
  // not hold is not yet unknown.
  resolved: {
    type: Boolean,
    default: false,
  },
  // withNoRepository offers "No Git repository" at the top of the repository list, for
  // the pipelines targeting none. Only the views whose API reads it turn it on.
  withNoRepository: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits(['update:repositories', 'update:branches'])

const { xs } = useDisplay()

const repositoryList = computed(() => repositoryItems(props.scms, props.resolved ? props.repositories : [], { withNoRepository: props.withNoRepository }))
// The branches only narrow real repositories: "No Git repository" has none to pick.
const realRepositories = computed(() => props.repositories.filter((url) => url !== NO_REPOSITORY))
const branchList = computed(() => branchItems(props.scms, props.repositories, props.resolved ? props.branches : []))
const branchIds = computed(() => props.branches.map((branch) => branch.id))

// updateRepositories drops the branches of a repository no longer picked.
function updateRepositories(value) {
  const urls = value || []
  emit('update:repositories', urls)
  const kept = props.branches.filter((branch) => urls.includes(branch.repository))
  if (kept.length !== props.branches.length) {
    emit('update:branches', kept)
  }
}

// updateBranches keeps each branch with its repository, from the list, or from what was
// picked before for a branch the list does not know.
function updateBranches(value) {
  const branches = []
  for (const id of value || []) {
    const scm = props.scms.find((item) => item.ID === id)
    const repository = scm?.URL || props.branches.find((branch) => branch.id === id)?.repository
    if (repository) {
      branches.push({ id, repository })
    }
  }
  emit('update:branches', branches)
}

function repositoryChip(title) {
  const text = String(title || '')
  if (!xs.value || !text.includes('/')) {
    return text
  }
  return text.slice(text.indexOf('/') + 1)
}

// repositoryName is the last part of a repository's host and path, such as "udash".
function repositoryName(path) {
  return String(path || '').split('/').filter(Boolean).at(-1) || ''
}

function atMost(max, noun) {
  return (value) => (value || []).length <= max || `At most ${max} ${noun}`
}
</script>

<style scoped>
/* A chip may take the whole width of the field before its text is shortened. */
:deep(.v-autocomplete__selection) {
  max-width: 100%;
  min-width: 0;
}

:deep(.v-autocomplete__selection .v-chip) {
  max-width: 100%;
}

:deep(.v-autocomplete__selection .v-chip__content) {
  min-width: 0;
}

.filter-chip-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

/* A length, not a share: the chip sizes itself to its text, so a share would shrink
   with it. */
.filter-chip-context {
  flex-shrink: 0;
  max-width: 18ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-inline-start: 0.5ch;
  opacity: 0.72;
}

.filter-chip-context::before {
  content: '· ';
}
</style>
