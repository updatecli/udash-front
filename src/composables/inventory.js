// The package inventory lists every package version Updatecli pipelines handle, by its
// versionless package URL (purl) and its version. These helpers keep the request and
// link formats in one place, since the inventory page, the pipeline view and the
// reports page all speak them.

import { sanitizeRepositories, sanitizeScmIds } from '@/composables/scm'

// INVENTORY_ROLES says how a pipeline handles a package version. The API stores the
// value, the title is what a reader picks from.
export const INVENTORY_ROLES = [
  {
    value: 'in_use',
    title: 'In use',
    subtitle: 'The version a target found in a repository',
  },
  {
    value: 'available',
    title: 'Available',
    subtitle: 'The version a source found, such as the latest release',
  },
]

export const INVENTORY_ROLE_VALUES = INVENTORY_ROLES.map((role) => role.value)

// SKIPPED_OPTIONS filter on the versions someone ignored. The API calls them skipped;
// the interface says "ignored", Updatecli's word, since "skipped" is a pipeline result.
export const SKIPPED_OPTIONS = [
  { value: 'skipped', title: 'Ignored only' },
  { value: 'not_skipped', title: 'Not ignored' },
]

export const SKIPPED_VALUES = SKIPPED_OPTIONS.map((option) => option.value)

// OUTDATED_OPTIONS filter on whether a repository runs what its pipelines found
// available. The API decides it per pipeline: a pipeline is behind when the version its
// target found in use is not the one its source found.
export const OUTDATED_OPTIONS = [
  { value: 'outdated', title: 'Update available' },
  { value: 'current', title: 'Up to date' },
]

export const OUTDATED_VALUES = OUTDATED_OPTIONS.map((option) => option.value)

// looksLikeVersion tells a version from a value that only happens to pass the API's
// checks, such as a digest or a line of a file a target rewrites whole.
export function looksLikeVersion(value) {
  const text = String(value || '')
  return text.length <= 64 && /\d/.test(text) && /^[\w.+~:@-]+$/.test(text)
}

// shortenValue keeps the start and the end of a long value, where versions and digests
// differ, and drops the middle.
export function shortenValue(value, max = 24) {
  const text = String(value ?? '')
  if (text.length <= max) {
    return text
  }
  const keep = max - 1
  const head = Math.ceil(keep / 2)
  return `${text.slice(0, head)}…${text.slice(text.length - (keep - head))}`
}

// MAX_NAME_LENGTH is the longest package name the API searches for, in UTF-8 bytes as Go
// counts them: an accented or non-Latin character takes two to four.
export const MAX_NAME_LENGTH = 200

// MAX_VERSION_LENGTH is the longest version the API accepts, in UTF-8 bytes.
export const MAX_VERSION_LENGTH = 128

// utf8Length counts the UTF-8 bytes of a value, the length the API checks.
export function utf8Length(value) {
  return new TextEncoder().encode(String(value ?? '')).length
}

// truncateUtf8 keeps the start of a value that fits in max UTF-8 bytes, without cutting
// a character in two.
export function truncateUtf8(value, max) {
  let out = ''
  let bytes = 0
  for (const character of String(value ?? '')) {
    const size = utf8Length(character)
    if (bytes + size > max) {
      break
    }
    out += character
    bytes += size
  }
  return out
}

// validatePackageQuery checks the Package field of a filter: part of a name, or a package
// URL. It returns true, or what is wrong, as a Vuetify rule does.
export function validatePackageQuery(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!isPurl(text)) {
    // The API measures the name in lower case.
    return utf8Length(text.toLowerCase()) <= MAX_NAME_LENGTH || `This name is too long: at most ${MAX_NAME_LENGTH} characters, fewer for accented or non-Latin ones`
  }
  return /^pkg:[^/\s]+\/\S+$/i.test(text) || 'A package URL looks like pkg:type/namespace/name'
}

// validateVersion checks a version the way the API does before searching: at least one
// digit, no space, at most MAX_VERSION_LENGTH bytes. An empty version means every version.
export function validateVersion(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) {
    return true
  }
  if (/\s/.test(text)) {
    return 'A version holds no spaces'
  }
  if (!/\d/.test(text)) {
    return 'A version holds at least one digit, such as 1.27.3'
  }
  return utf8Length(text) <= MAX_VERSION_LENGTH || `A version holds at most ${MAX_VERSION_LENGTH} characters`
}

// isPurl tells a package URL, which picks one package, from part of a name, which
// searches for packages.
export function isPurl(value) {
  return typeof value === 'string' && value.trim().toLowerCase().startsWith('pkg:')
}

// inventoryRequestBody turns the inventory filter into the body of
// POST /inventory/scms/search, or of POST /inventory/packages/search. Unset fields are left out: the API reads an absent
// field as "no filter", and an empty string as a value to match.
export function inventoryRequestBody(filter) {
  const body = {}

  if (filter?.startTime && filter.endTime) {
    body.start_time = filter.startTime
    body.end_time = filter.endTime
  }

  for (const [key, field] of [['purl', 'purl'], ['version', 'version'], ['role', 'role'], ['pipelineId', 'pipeline_id']]) {
    const value = typeof filter?.[key] === 'string' ? filter[key].trim() : ''
    if (value) {
      body[field] = value
    }
  }

  // A usage matches in any branch of these repositories, or in any of these branches.
  const repositories = sanitizeRepositories(filter?.repositories)
  if (repositories.length > 0) {
    body.repositories = repositories
  }
  const scmids = sanitizeScmIds(filter?.scmids)
  if (scmids.length > 0) {
    body.scmids = scmids
  }

  // A version only means something for a package: the API would match it across every
  // package sharing that version number.
  if (!body.purl) {
    delete body.version
  }

  // A name searches across packages; a package URL already picks one. It goes in lower
  // case, as the API reads it and validatePackageQuery measures it: lower case can take
  // more bytes, as İ does.
  const name = typeof filter?.name === 'string' ? filter.name.trim().toLowerCase() : ''
  if (name && !body.purl) {
    body.name = truncateUtf8(name, MAX_NAME_LENGTH)
  }

  // A package URL names its own ecosystem.
  const types = body.purl ? [] : sanitizeTypes(filter?.types)
  if (types.length > 0) {
    body.types = types
  }

  if (filter?.skipped === 'skipped') {
    body.skipped = true
  } else if (filter?.skipped === 'not_skipped') {
    body.skipped = false
  }

  if (filter?.outdated === 'outdated') {
    body.outdated = true
  } else if (filter?.outdated === 'current') {
    body.outdated = false
  }

  return body
}

// sanitizeTypes keeps the purl types, such as "docker", of a saved or shared filter, in
// lower case and once each. The purl specification only allows letters, digits, ".",
// "+" and "-", starting with a letter.
export function sanitizeTypes(value) {
  if (!Array.isArray(value)) {
    return []
  }
  const types = value
    .filter((type) => typeof type === 'string')
    .map((type) => type.trim().toLowerCase())
    .filter((type) => /^[a-z][a-z0-9.+-]*$/.test(type))
  return [...new Set(types)]
}

// parsePurl splits a package URL into what a reader scans for: its type, such as
// "docker", its name with its namespace, such as "library/nginx", and its qualifiers,
// such as "repository_url=ghcr.io". Two packages can share a name and differ only by
// their qualifiers. It returns null for anything that is not a purl.
export function parsePurl(purl) {
  const match = String(purl || '').match(/^pkg:([^/]+)\/([^?#@]+)(?:@[^?#]*)?(?:\?([^#]*))?/)
  if (!match) {
    return null
  }

  const decode = (value) => {
    try {
      return decodeURIComponent(value)
    } catch {
      // A malformed escape: show it as it came.
      return value
    }
  }

  const qualifiers = (match[3] || '')
    .split('&')
    .filter(Boolean)
    .map(decode)
    .join(' ')

  return { type: match[1].toLowerCase(), name: decode(match[2].replace(/\/+$/, '')), qualifiers }
}

// reportsLink returns the reports page narrowed to the pipelines handling a package, or
// a version of it, in one repository branch when scmid is given.
export function reportsLink({ purl, version, scmid }) {
  const query = { purl }
  if (version) {
    query.version = version
  }
  if (scmid) {
    query.scmid = scmid
  }
  return { path: '/pipeline/reports', query }
}

// inventoryLink returns the inventory page narrowed to a package, or a version of it.
export function inventoryLink({ purl, version }) {
  const query = { purl }
  if (version) {
    query.version = version
  }
  return { path: '/inventory', query }
}

// sameVersion compares two versions the way the API does for git tags and semver: a
// leading "v" in front of a digit does not count.
export function sameVersion(a, b) {
  const trim = (v) => String(v || '').trim().replace(/^[vV](?=\d)/, '')
  return trim(a) !== '' && trim(a) === trim(b)
}
