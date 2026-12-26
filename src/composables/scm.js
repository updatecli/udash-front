import { displayRepositoryURL } from '@/composables/url'

// listRepositories returns each repository of an scm list once, as the items of the
// Git repository picker: id is the url, text its host and path. They are sorted by
// text, so a long list reads alphabetically whatever order the API used.
export function listRepositories(scms) {
  const seen = new Set()
  const repositories = []
  for (const scm of scms || []) {
    if (seen.has(scm.URL)) {
      continue
    }
    seen.add(scm.URL)
    repositories.push({ id: scm.URL, text: displayRepositoryURL(scm.URL) })
  }
  return repositories.sort((a, b) => a.text.localeCompare(b.text))
}

// listBranches returns the branches the scm list knows for a repository, once each, in
// the order the API listed them.
export function listBranches(scms, repositoryUrl) {
  if (!repositoryUrl) {
    return []
  }
  return [...new Set((scms || []).filter((scm) => scm.URL === repositoryUrl).map((scm) => scm.Branch))]
}

// NO_REPOSITORY is the picker value standing for the pipelines targeting no Git
// repository. The report, pull request, summary and inventory searches read it as the
// scm id "none", combined with the other picks: what matches either is kept. Only the
// scm search, which groups by repository, refuses it.
export const NO_REPOSITORY = 'none'

// MAX_REPOSITORIES is the most repositories one filter sends, the limit the API enforces.
export const MAX_REPOSITORIES = 50

// MAX_REPOSITORY_LENGTH is the longest repository url the API accepts.
const MAX_REPOSITORY_LENGTH = 2048

// sanitizeRepositories keeps the repository urls of a saved or shared filter: strings,
// trimmed, once each, at most MAX_REPOSITORIES. It takes a list or a single url, as a
// link with one repository carries.
export function sanitizeRepositories(value) {
  const list = Array.isArray(value) ? value : [value]
  const urls = list
    .filter((url) => typeof url === 'string')
    .map((url) => url.trim())
    .filter((url) => url && url.length <= MAX_REPOSITORY_LENGTH)
  return [...new Set(urls)].slice(0, MAX_REPOSITORIES)
}

// repositoryItems returns the items of a repository picker: one per repository, by
// host and path, with its branches below, sorted. A selected url the list does not know
// comes first, so a filter in use always shows. withNoRepository puts the entry for the
// pipelines targeting no repository at the top.
export function repositoryItems(scms, selected = [], { withNoRepository = false } = {}) {
  const items = listRepositories(scms).map((repository) => {
    const branches = listBranches(scms, repository.id)
    return {
      value: repository.id,
      title: repository.text,
      subtitle: branches.length > 3 ? `${branches.length} branches` : branches.join(' · '),
    }
  })
  const known = new Set(items.map((item) => item.value))
  const unknown = sanitizeRepositories(selected)
    .filter((url) => !known.has(url) && url !== NO_REPOSITORY)
    .map((url) => ({ value: url, title: displayRepositoryURL(url) || url, subtitle: 'Not in the repository list' }))
  const none = withNoRepository
    ? [{ value: NO_REPOSITORY, title: 'No Git repository', subtitle: 'Pipelines that target no repository' }]
    : []
  return [...none, ...unknown, ...items]
}

// MAX_BRANCHES is the most branches one filter sends: the API takes at most 50 scm ids.
export const MAX_BRANCHES = 50

// sanitizeBranches keeps the branches of a saved or shared filter: each is an scm id and
// the url of its repository, which lets the filter apply before the scm list loads. It
// keeps them all, past MAX_BRANCHES too: cutting some would leave their repository with
// no branch picked, which reads as every branch of it. isOverScmLimits refuses them.
export function sanitizeBranches(value) {
  if (!Array.isArray(value)) {
    return []
  }
  const seen = new Set()
  const branches = []
  for (const branch of value) {
    const id = typeof branch?.id === 'string' ? branch.id.trim() : ''
    const repository = sanitizeRepositories(branch?.repository)[0]
    if (!id || !repository || seen.has(id)) {
      continue
    }
    seen.add(id)
    branches.push({ id, repository })
  }
  return branches
}

// branchItems returns the items of a branch picker: the branches of the selected
// repositories, the branch as title and its repository below, sorted by repository then
// branch. A picked branch the list does not know comes first, marked.
export function branchItems(scms, repositories, branches = []) {
  const selected = new Set(repositories || [])
  const items = (scms || [])
    .filter((scm) => scm?.ID && selected.has(scm.URL))
    .map((scm) => ({ value: scm.ID, title: scm.Branch || '', subtitle: displayRepositoryURL(scm.URL) }))
    .sort((a, b) => a.subtitle.localeCompare(b.subtitle) || a.title.localeCompare(b.title))
  const known = new Set(items.map((item) => item.value))
  const unknown = sanitizeBranches(branches)
    .filter((branch) => !known.has(branch.id) && selected.has(branch.repository))
    .map((branch) => ({ value: branch.id, title: 'Unknown branch', subtitle: displayRepositoryURL(branch.repository) }))
  return [...unknown, ...items]
}

// scmSelection turns the picked repositories and branches into what the API reads. A
// repository with branches picked keeps only those, sent as scm ids; one without keeps
// every branch, sent as a repository. A branch whose repository is no longer picked is
// dropped. The API keeps what matches either list.
//
// withNoRepository sends NO_REPOSITORY, when picked, as the scm id "none". Without it,
// for a search that does not read it, it is dropped.
export function scmSelection(repositories, branches, { withNoRepository = false } = {}) {
  const all = sanitizeRepositories(repositories)
  const urls = all.filter((url) => url !== NO_REPOSITORY)
  const picked = sanitizeBranches(branches).filter((branch) => urls.includes(branch.repository))
  const narrowed = new Set(picked.map((branch) => branch.repository))
  const scmids = picked.map((branch) => branch.id)
  if (withNoRepository && all.includes(NO_REPOSITORY)) {
    scmids.unshift(NO_REPOSITORY)
  }
  return {
    repositories: urls.filter((url) => !narrowed.has(url)),
    scmids,
  }
}

// branchLimit is how many branches can be picked next to the repositories: MAX_BRANCHES,
// less the scm id "No Git repository" takes when it is picked, so the request never
// holds more ids than the API accepts and none is cut off.
export function branchLimit(repositories) {
  return (repositories || []).includes(NO_REPOSITORY) ? MAX_BRANCHES - 1 : MAX_BRANCHES
}

// isOverScmLimits tells a pick holds more repositories or branches than one request
// can send.
export function isOverScmLimits(repositories, branches) {
  return (repositories || []).length > MAX_REPOSITORIES || (branches || []).length > branchLimit(repositories)
}

// sanitizeScmIds keeps the scm ids a request sends: strings, trimmed, once each, at most
// MAX_BRANCHES.
export function sanitizeScmIds(value) {
  const list = Array.isArray(value) ? value : [value]
  const ids = list.filter((id) => typeof id === 'string').map((id) => id.trim()).filter(Boolean)
  return [...new Set(ids)].slice(0, MAX_BRANCHES)
}
