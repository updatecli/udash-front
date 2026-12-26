import { describe, expect, it } from 'vitest'
import { NO_REPOSITORY, branchLimit, isOverScmLimits, MAX_BRANCHES, MAX_REPOSITORIES, branchItems, listRepositories, repositoryItems, sanitizeBranches, sanitizeRepositories, scmSelection } from '@/composables/scm'

const scms = [
  { ID: 's3', URL: 'https://gitlab.com/updatecli/udash.git', Branch: 'main' },
  { ID: 's2', URL: 'https://github.com/updatecli/udash.git', Branch: 'v1' },
  { ID: 's1', URL: 'https://github.com/updatecli/udash.git', Branch: 'main' },
]

describe('listRepositories', () => {
  it('lists each repository once, sorted by host and path', () => {
    expect(listRepositories(scms).map((r) => r.text)).toEqual(['github.com/updatecli/udash', 'gitlab.com/updatecli/udash'])
  })
})

describe('sanitizeRepositories', () => {
  it('keeps trimmed urls once each, from a list or a single url', () => {
    expect(sanitizeRepositories([' https://a.git ', 'https://a.git', '', 3, null, 'https://b.git'])).toEqual(['https://a.git', 'https://b.git'])
    expect(sanitizeRepositories('https://a.git')).toEqual(['https://a.git'])
    expect(sanitizeRepositories(undefined)).toEqual([])
    expect(sanitizeRepositories(['x'.repeat(2049)])).toEqual([])
  })

  it('keeps at most the repositories the API accepts', () => {
    expect(sanitizeRepositories(Array.from({ length: MAX_REPOSITORIES + 5 }, (_, i) => `https://r${i}.git`))).toHaveLength(MAX_REPOSITORIES)
  })
})

describe('repositoryItems', () => {
  it('lists one item per repository, sorted, with its branches below', () => {
    expect(repositoryItems(scms)).toEqual([
      { value: 'https://github.com/updatecli/udash.git', title: 'github.com/updatecli/udash', subtitle: 'v1 · main' },
      { value: 'https://gitlab.com/updatecli/udash.git', title: 'gitlab.com/updatecli/udash', subtitle: 'main' },
    ])
  })

  it('counts the branches of a repository with many', () => {
    const many = ['a', 'b', 'c', 'd'].map((branch, i) => ({ ID: `m${i}`, URL: 'https://x.org/r.git', Branch: branch }))
    expect(repositoryItems(many)[0].subtitle).toBe('4 branches')
  })

  it('puts a selected url the list does not know first, marked', () => {
    expect(repositoryItems(scms, ['https://gone.org/old.git'])[0]).toEqual({
      value: 'https://gone.org/old.git', title: 'gone.org/old', subtitle: 'Not in the repository list',
    })
    expect(repositoryItems([], ['https://gone.org/old.git'])).toHaveLength(1)
  })
})

const GH = 'https://github.com/updatecli/udash.git'
const GL = 'https://gitlab.com/updatecli/udash.git'

describe('sanitizeBranches', () => {
  it('keeps branches with an id and a repository, once each', () => {
    expect(sanitizeBranches([
      { id: ' s1 ', repository: GH }, { id: 's1', repository: GH }, { id: 's2' }, null, 'x', { id: 's3', repository: GL },
    ])).toEqual([{ id: 's1', repository: GH }, { id: 's3', repository: GL }])
    expect(sanitizeBranches('s1')).toEqual([])
  })

  it('keeps branches past the limit, which the filter then refuses rather than widening a repository', () => {
    const many = Array.from({ length: MAX_BRANCHES + 3 }, (_, i) => ({ id: `s${i}`, repository: GH }))
    expect(sanitizeBranches(many)).toHaveLength(MAX_BRANCHES + 3)
    expect(isOverScmLimits([GH], sanitizeBranches(many))).toBe(true)
  })
})

describe('branchItems', () => {
  it('lists the branches of the picked repositories only, by repository then branch', () => {
    expect(branchItems(scms, [GH])).toEqual([
      { value: 's1', title: 'main', subtitle: 'github.com/updatecli/udash' },
      { value: 's2', title: 'v1', subtitle: 'github.com/updatecli/udash' },
    ])
    expect(branchItems(scms, [])).toEqual([])
  })

  it('puts a picked branch the list does not know first, marked', () => {
    expect(branchItems(scms, [GH], [{ id: 'gone', repository: GH }])[0])
      .toEqual({ value: 'gone', title: 'Unknown branch', subtitle: 'github.com/updatecli/udash' })
  })
})

describe('scmSelection', () => {
  it('sends a repository without picked branches whole, and the picked branches of another', () => {
    expect(scmSelection([GH, GL], [{ id: 's2', repository: GH }])).toEqual({ repositories: [GL], scmids: ['s2'] })
  })

  it('drops the branches of a repository no longer picked', () => {
    expect(scmSelection([GL], [{ id: 's2', repository: GH }])).toEqual({ repositories: [GL], scmids: [] })
    expect(scmSelection([], [{ id: 's2', repository: GH }])).toEqual({ repositories: [], scmids: [] })
  })
})

describe('No Git repository', () => {
  const scms = [{ ID: 's1', URL: 'https://github.com/updatecli/udash.git', Branch: 'main' }]

  it('is offered first only when asked for, and never marked unknown', () => {
    expect(repositoryItems(scms, [NO_REPOSITORY]).map((item) => item.value)).toEqual(['https://github.com/updatecli/udash.git'])

    const items = repositoryItems(scms, [NO_REPOSITORY], { withNoRepository: true })
    expect(items.map((item) => item.value)).toEqual([NO_REPOSITORY, 'https://github.com/updatecli/udash.git'])
    expect(items[0].title).toBe('No Git repository')
  })

  it('is sent as the scm id "none", next to the repositories and branches picked', () => {
    const gh = 'https://github.com/updatecli/udash.git'
    const gl = 'https://gitlab.com/updatecli/udash.git'
    expect(scmSelection([NO_REPOSITORY], [], { withNoRepository: true })).toEqual({ repositories: [], scmids: ['none'] })
    expect(scmSelection([NO_REPOSITORY, gh, gl], [{ id: 's1', repository: gh }], { withNoRepository: true }))
      .toEqual({ repositories: [gl], scmids: ['none', 's1'] })
  })

  it('is dropped where the API does not read it', () => {
    expect(scmSelection([NO_REPOSITORY], [])).toEqual({ repositories: [], scmids: [] })
  })
})

describe('scm limits', () => {
  const branches = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, repository: 'https://github.com/updatecli/udash.git' }))

  it('keeps one id for "No Git repository" out of the branch limit', () => {
    expect(branchLimit(['https://github.com/updatecli/udash.git'])).toBe(MAX_BRANCHES)
    expect(branchLimit([NO_REPOSITORY, 'https://github.com/updatecli/udash.git'])).toBe(MAX_BRANCHES - 1)
  })

  it('refuses a pick whose ids would not all fit in one request', () => {
    const repositories = ['https://github.com/updatecli/udash.git']
    expect(isOverScmLimits(repositories, branches(MAX_BRANCHES))).toBe(false)
    expect(isOverScmLimits([NO_REPOSITORY, ...repositories], branches(MAX_BRANCHES))).toBe(true)
    expect(isOverScmLimits([NO_REPOSITORY, ...repositories], branches(MAX_BRANCHES - 1))).toBe(false)
  })
})
