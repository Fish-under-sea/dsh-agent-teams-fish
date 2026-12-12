import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

// npm writes a package's README into the tarball at publish time and offers no way
// to update it afterwards, so a README that still names an older plugin version is
// only fixable by cutting another release. Catch it before the tag is pushed.

// Only this fork's README is checked: the upstream READMEs are kept verbatim for
// attribution and legitimately name their own historical versions. npm freezes a
// package's README at publish time, so ours must not name a stale version.
const README_FILES = ['README.md', 'README.en.md']

// This fork's README documents which upstream tag it is based on. That baseline is
// historic by design and will differ from this package's own version, so it is
// allowed to appear verbatim; every OTHER retired version must stay inside a
// release-notes link.
const UPSTREAM_BASELINE_VERSIONS = ['0.1.29', '0.1.33']

// A README may name only the version being released. Older plugin versions stay
// reachable through their own release-notes links, which every check strips first.
function stripReleaseNoteLinks(markdown) {
  return markdown.replace(/\[[^\]]*\]\([^)]*release-notes\/v[0-9A-Za-z.-]+\.md[^)]*\)/g, '')
}

function escapeForRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function publishedVersions(notesDirectory) {
  return readdirSync(notesDirectory)
    .map(name => /^v(.+)\.md$/.exec(name)?.[1])
    .filter(Boolean)
    .sort()
}

export function findStaleVersionReferences(markdown, version, known) {
  const body = stripReleaseNoteLinks(markdown)
  const stale = []
  for (const candidate of known) {
    if (candidate === version) continue
    if (UPSTREAM_BASELINE_VERSIONS.includes(candidate)) continue
    // Match whole versions only: `0.1.5` must not be found inside `0.1.5-rc.1`.
    const pattern = new RegExp(`(?<![0-9A-Za-z.-])${escapeForRegExp(candidate)}(?![0-9A-Za-z.-])`, 'g')
    for (const match of body.matchAll(pattern)) {
      stale.push({ version: candidate, index: match.index })
    }
  }
  return stale
}

export function findPinnedInstallVersions(markdown) {
  return [...markdown.matchAll(/dsh-agent-teams-fish@([0-9A-Za-z.-]+)/g)].map(match => match[1])
}

export function extractH2Headings(markdown) {
  const headings = []
  let inFence = false
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const match = /^##\s+(.+?)\s*$/.exec(line)
    if (match) headings.push(match[1])
  }
  return headings
}

export function findUnpinnedInstallSpecs(markdown) {
  // Check install/add commands (`dsh plugin ... add ... @scope/pkg[@version]`)
  // without false-positives on headings (`# @scope/pkg`), `--filter @scope/pkg`,
  // prose mentions, or URLs.
  const specs = []
  for (const line of markdown.split(/\r?\n/)) {
    if (!/\bdsh\s+plugin\b/.test(line)) continue
    const withoutUrls = line.replace(/https?:\/\/[^\s)"'<>]+/g, '')
    for (const match of withoutUrls.matchAll(/@(?:fish-under-sea\/dsh-agent-teams-fish|nanmicoder\/dsh-agent-teams)(?:@([0-9A-Za-z.-]+))?/g)) {
      const [full, spec] = match
      if (spec === undefined || spec === 'latest') {
        specs.push(full)
      }
    }
  }
  return specs
}

export function checkReadmeVersions({ version, known, files }) {
  const problems = []
  for (const [name, markdown] of Object.entries(files)) {
    for (const stale of findStaleVersionReferences(markdown, version, known)) {
      problems.push(`${name} still names ${stale.version} outside a release-notes link`)
    }
    for (const pinned of findPinnedInstallVersions(markdown)) {
// The stable channel requests an update without pinning a numeric version.
      if (pinned !== version && pinned !== 'latest') {
        problems.push(`${name} pins dsh-agent-teams-fish@${pinned} but the package is ${version}`)
      }
    }
  }
  return problems
}

export function checkReadmeStructure(files) {
  const problems = []
  for (const [name, markdown] of Object.entries(files)) {
    for (const spec of findUnpinnedInstallSpecs(markdown)) {
      problems.push(`${name} contains unpinned npm spec ${spec}; pin the exact version to avoid pnpm 11's 24h release-age fallback`)
    }
  }
  const primary = 'README.md' in files ? 'README.md' : undefined
  const secondary = 'README.en.md' in files ? 'README.en.md' : ('README_ZH.md' in files ? 'README_ZH.md' : undefined)
  if (primary && secondary) {
    const a = extractH2Headings(files[primary])
    const b = extractH2Headings(files[secondary])
    if (a.length !== b.length) {
      problems.push(`${primary} (${a.length} H2 sections) and ${secondary} (${b.length} H2 sections) have drifted in section structure`)
    }
  }
  return problems
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const notesDirectory = fileURLToPath(new URL('../release-notes', import.meta.url))
  const files = Object.fromEntries(
    README_FILES.map(name => [name, readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')])
  )
  const problems = [
    ...checkReadmeVersions({
      version: pkg.version,
      known: publishedVersions(notesDirectory),
      files
    }),
    ...checkReadmeStructure(files),
  ]
  if (problems.length > 0) {
    console.error(`README check failed for ${pkg.version}:`)
    for (const problem of problems) console.error(`  - ${problem}`)
    console.error('Sync the README version references, pinned npm specs, and bilingual H2 sections.')
    process.exit(1)
  }
  console.log(`README version references and structure match ${pkg.version}`)
}
