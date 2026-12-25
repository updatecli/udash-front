import { describe, expect, it } from 'vitest'
import { MAX_NAME_LENGTH, inventoryRequestBody, isPurl, looksLikeVersion, parsePurl, reportsLink, sameVersion, sanitizeTypes, shortenValue, truncateUtf8, utf8Length, validatePackageQuery, validateVersion } from '@/composables/inventory'

describe('inventoryRequestBody', () => {
  it('sends only the fields that are set, under the names the API reads', () => {
    expect(inventoryRequestBody({
      startTime: 's', endTime: 'e', purl: ' pkg:docker/library/nginx ', version: '1.27',
      repositories: ['https://a.git'], role: 'in_use', skipped: 'skipped', pipelineId: 'p1',
    })).toEqual({
      start_time: 's', end_time: 'e', purl: 'pkg:docker/library/nginx', version: '1.27',
      repositories: ['https://a.git'], role: 'in_use', skipped: true, pipeline_id: 'p1',
    })
  })

  it('sends the repositories, once each', () => {
    expect(inventoryRequestBody({ repositories: [' https://a.git ', 'https://b.git', 'https://a.git', ''] }))
      .toEqual({ repositories: ['https://a.git', 'https://b.git'] })
    expect(inventoryRequestBody({ repositories: [] })).toEqual({})
  })

  it('leaves out empty values rather than matching on them', () => {
    expect(inventoryRequestBody({ purl: '', repositories: [], role: '', skipped: '' })).toEqual({})
  })

  it('drops a version without a package, which would match every package sharing it', () => {
    expect(inventoryRequestBody({ version: '1.0.0' })).toEqual({})
  })

  it('sends part of a name with the ecosystems, but not next to a package URL', () => {
    expect(inventoryRequestBody({ name: ' nginx ', types: ['docker'] })).toEqual({ name: 'nginx', types: ['docker'] })
    expect(inventoryRequestBody({ name: 'nginx', purl: 'pkg:docker/library/nginx' })).toEqual({ purl: 'pkg:docker/library/nginx' })
  })

  it('reads not_skipped as skipped false', () => {
    expect(inventoryRequestBody({ skipped: 'not_skipped' })).toEqual({ skipped: false })
  })
})

describe('isPurl', () => {
  it('tells a package URL from part of a name', () => {
    expect(isPurl(' PKG:docker/library/nginx')).toBe(true)
    expect(isPurl('nginx')).toBe(false)
    expect(isPurl(undefined)).toBe(false)
  })
})

describe('parsePurl', () => {
  it('splits the type from the namespaced name', () => {
    expect(parsePurl('pkg:docker/library/nginx')).toEqual({ type: 'docker', name: 'library/nginx', qualifiers: '' })
  })

  it('keeps qualifiers apart from the name, and decodes both', () => {
    expect(parsePurl('pkg:npm/%40vue/core?repository_url=https%3A%2F%2Fr.example&arch=x#sub'))
      .toEqual({ type: 'npm', name: '@vue/core', qualifiers: 'repository_url=https://r.example arch=x' })
  })

  it('returns null for what is not a purl', () => {
    expect(parsePurl('nginx')).toBeNull()
    expect(parsePurl(undefined)).toBeNull()
  })
})

describe('sameVersion', () => {
  it('ignores a leading v in front of a digit', () => {
    expect(sameVersion('v1.2.0', '1.2.0')).toBe(true)
    expect(sameVersion('1.2.0', '1.2.1')).toBe(false)
    expect(sameVersion('', '')).toBe(false)
  })
})

describe('reportsLink', () => {
  it('narrows the reports to a package version in one repository branch', () => {
    expect(reportsLink({ purl: 'pkg:github/ovh/venom', version: '1.2.0', scmid: 's1' }))
      .toEqual({ path: '/pipeline/reports', query: { purl: 'pkg:github/ovh/venom', version: '1.2.0', scmid: 's1' } })
    expect(reportsLink({ purl: 'pkg:github/ovh/venom' }))
      .toEqual({ path: '/pipeline/reports', query: { purl: 'pkg:github/ovh/venom' } })
  })
})

describe('looksLikeVersion', () => {
  it('accepts versions, tags and digests', () => {
    expect(looksLikeVersion('1.27.3')).toBe(true)
    expect(looksLikeVersion('1.27-alpine')).toBe(true)
    expect(looksLikeVersion('sha256:0123abcd')).toBe(true)
  })

  it('flags what a target rewriting a whole file reports', () => {
    expect(looksLikeVersion('image=nginx,tag=1.2.3')).toBe(false)
    expect(looksLikeVersion('a/b/c')).toBe(false)
    expect(looksLikeVersion('x'.repeat(30) + '1'.repeat(40))).toBe(false)
  })
})

describe('shortenValue', () => {
  it('keeps the start and the end of a long value', () => {
    const value = 'sha256:0123456789abcdef0123456789abcdef'
    const short = shortenValue(value, 16)
    expect(short).toHaveLength(16)
    expect(short.startsWith('sha256:0')).toBe(true)
    expect(short.endsWith('abcdef')).toBe(true)
    expect(short).toContain('…')
    expect(shortenValue('1.2.3', 16)).toBe('1.2.3')
  })
})

describe('inventoryRequestBody outdated', () => {
  it('maps the outdated filter to a boolean', () => {
    expect(inventoryRequestBody({ outdated: 'outdated' }).outdated).toBe(true)
    expect(inventoryRequestBody({ outdated: 'current' }).outdated).toBe(false)
    expect(inventoryRequestBody({}).outdated).toBeUndefined()
  })
})

describe('inventoryRequestBody types', () => {
  it('sends the ecosystems, unless a package URL names one', () => {
    expect(inventoryRequestBody({ types: ['Docker', 'helm', 'docker'] }).types).toEqual(['docker', 'helm'])
    expect(inventoryRequestBody({ types: ['docker'], purl: 'pkg:helm/x' }).types).toBeUndefined()
    expect(inventoryRequestBody({ types: [] }).types).toBeUndefined()
  })
})

describe('sanitizeTypes', () => {
  it('keeps only purl types', () => {
    expect(sanitizeTypes(['docker', ' GoLang ', 'dock%', 3, '1abc'])).toEqual(['docker', 'golang'])
    expect(sanitizeTypes('docker')).toEqual([])
  })
})

describe('validateVersion', () => {
  it('accepts what the API searches for, and every version when empty', () => {
    expect(validateVersion('')).toBe(true)
    expect(validateVersion(' v1.27.3 ')).toBe(true)
    expect(validateVersion('nginx:1.27')).toBe(true)
  })

  it('refuses what the API refuses', () => {
    expect(validateVersion('latest')).toContain('digit')
    expect(validateVersion('1.0 beta')).toContain('spaces')
    expect(validateVersion('1'.repeat(129))).toContain('128')
    expect(validateVersion('1' + 'é'.repeat(64))).toContain('128')
  })
})

describe('validatePackageQuery', () => {
  it('measures a name in UTF-8 bytes, as the API does', () => {
    expect(validatePackageQuery('a'.repeat(MAX_NAME_LENGTH))).toBe(true)
    expect(validatePackageQuery('漢'.repeat(67))).toContain('too long')
    expect(validatePackageQuery('漢'.repeat(66))).toBe(true)
  })

  it('checks the shape of a package URL', () => {
    expect(validatePackageQuery('pkg:npm/lodash')).toBe(true)
    expect(validatePackageQuery('pkg:npm')).toContain('pkg:type/namespace/name')
  })
})

describe('truncateUtf8', () => {
  it('keeps whole characters within the byte limit', () => {
    expect(truncateUtf8('aé漢', 3)).toBe('aé')
    expect(truncateUtf8('aé漢', 6)).toBe('aé漢')
    expect(utf8Length(inventoryRequestBody({ name: '漢'.repeat(100) }).name)).toBeLessThanOrEqual(MAX_NAME_LENGTH)
  })
})
