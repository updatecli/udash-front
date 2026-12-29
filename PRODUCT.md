# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary: engineers triaging updates.** Platform, DevOps and maintainer engineers who run Updatecli in CI across many Git repositories. They open Udash to find what needs a human: pipelines that failed, changes Updatecli applied, and changes waiting in pull requests nobody has merged. They work from a desk and also check in from a phone, often arriving from a pull request or CI notification.
- **Secondary: anonymous visitors to public instances.** People browsing an instance configured as `public` who want to see update health without an account. Design must never break or mislead them, but the design isn't optimised for them.

## Product Purpose

Udash is the web dashboard for Updatecli. Updatecli runners publish their pipeline reports to the Udash API, and Udash turns them into three things:

- activity over time
- a per-repository and per-branch status overview
- the full detail of each report

Success is a triager who can tell within seconds which repositories and branches need action, then drill down to the exact source, condition, target or action responsible.

## Positioning

- **Native to Updatecli.** It speaks Updatecli's own model rather than generic pass/fail. A pipeline has sources, conditions, targets and actions, and its result is one of ✔ ✗ ⚠ -.
- **Surfaces waiting pull requests.** A pipeline reports ✔ when there was nothing to change, including when the change is already waiting in an unmerged pull request. Udash separates those from the genuinely up-to-date ones.
- **Self-hosted, one image.** Operators run it themselves. A single image serves open, public and private instances, configured at runtime.
- **Open source.** Licensed AGPL v3 as part of the Updatecli project.

## Operating Context

- Deployed by operators behind their own nginx, often below a subpath. The runtime `config.json` sets:
  - `APP_BASE_PATH` (the subpath)
  - `API_BASE_URL`
  - `AUTH_ENABLED` and `AUTH_VISIBILITY` (`public` or `private`)
  - the OIDC settings
  - `MAX_HISTORY_DAYS` (1–366, default 30)
- Visibility modes decide what a signed-out visitor sees:
  - **Open** (auth disabled): everything is readable.
  - **Public**: data is readable. Signing in adds the profile and settings pages.
  - **Private**: data requires a session. A signed-out home page shows only the hero and a sign-in prompt.
- Runners authenticate with personal API tokens (`udash_pat_…`) created on the API tokens tab of the settings page, via `updatecli udash login` or environment variables in CI.
- The first-run path is: install Updatecli, authenticate, then run with `--experimental` to publish reports. The home page switches from onboarding to activity once reports exist.
- Many instances hold large report histories, so default queries stay narrow (the last day). Wider windows are only requested when someone asks for them.
  - **Inventory exceptions:** the package inventory defaults to the last 7 days, because a weekly pipeline would otherwise drop its packages out of view for six days out of seven. A link that asks where one package is used (`/inventory?purl=…`) covers the whole history window, since it asks about one package rather than browsing.

## Capabilities and Constraints

- **Routes:**
  - Home: activity chart, or onboarding when there are no reports
  - SCM dashboard: the overview, per repository and branch, with the open pull requests; each branch links to its reports
  - Reports: the run history, a filter then the table of pipeline runs, every run or the latest of each pipeline
  - Report detail: sources, conditions, targets, actions, graph, console output, changelog
  - Inventory: one group per package, headed by a summary of its repositories (how many, how many behind, how many run each version), with its first five repository branches under it, each with the version in use there next to the version available (`1.25.0 → 1.27.3`), and which versions are ignored. It narrows by ecosystem, the purl type, such as `docker` or `golang`, and by package: part of a name (`nginx`, in every ecosystem) or a full package URL for one package and its versions. Values that are not versions, such as a file a target rewrites whole, are shortened and marked "unrecognised value"
  - Vulnerabilities: the advisories, such as CVEs, that vulnerability databases like osv.dev report against the package versions of the inventory, the most severe first. It searches by advisory id (matched in full against the id and its aliases), by package (part of a name or a package URL, with a version), by severity, ecosystem and Git repository, "No Git repository" included. An opened advisory lists the inventory package versions it affects, each linking to the inventory and to the reports of the pipelines handling it. Severity is graded by weight, never by the red or amber reserved for results.
  - About
  - Profile: auth only
  - Settings: auth only, with a tab for the API tokens and one for the notification rules, which only administrators can manage
- **Result semantics (binding):**
  - ✔ = ran fine, nothing to change
  - ⚠ = Updatecli **applied a change**. It is not a warning, and must never be labelled "Warning" at pipeline level.
  - ✗ = failed, or a condition did not pass
  - \- = skipped

  On the source, condition and target rows, the same glyphs keep their per-step meaning.
- **Ignored versions:** an inventory package version can be marked ignored, so Updatecli pipelines leave it out. The API field is `skipped`, but the interface says **Ignore / Ignored**, Updatecli's own word, because "skipped" is already the `-` result. It never uses the warning colour.
- **Open action:** whether a pipeline carries an open pull request or merge request. This is a separate dimension from the result, not a fifth result.
- **Filter state** lives in the URL only, so a reload, a bookmark or a shared link brings it back. Nothing is saved in the browser: a view reached from the navigation starts from its default filter, and one view's filter never applies to another. Only the theme and the sign-in session are kept in localStorage, with keys scoped by base path.
- **Stack:** Vue 3, Vuetify 4, Chart.js, highlight.js, mermaid, served as a static SPA. The API enforces its own limits, for example a maximum of 1000 summary buckets and 366 history days.

## Brand Commitments

- The product name is **Udash**, presented as the Updatecli dashboard. The Updatecli logo is `updatecli.png`, served from the app base path.
- The footer credits the Updatecli Project.
- The About page and the licence stay reachable by anonymous visitors on every visibility mode.

## Evidence on Hand

- There are no testimonials, customer logos, adoption numbers or benchmarks, and none should be invented.
- The only real content is live report data from each instance, plus the Updatecli project links: GitHub, the Matrix chat, the docs at updatecli.io, and the issue tracker.

## Product Principles

1. **Attention first.** Lead with what needs a human: failures, applied changes, waiting pull requests. "All fine" should be quiet.
2. **Never misstate a result.** Labels, colours and charts follow Updatecli's result semantics exactly. An unknown or refused state is shown as unknown, never as "empty" or "fine".
3. **Safe by default for operators.** Nothing exposes data or widens load because someone upgraded without editing config. Defaults are the conservative choice.
4. **One build, every deployment.** Features must work across open, public and private modes and under any base path, without rebuilding.

## Accessibility & Inclusion

- Light and dark themes are equally first-class. Every surface must be readable and correct in both, plus the "system" mode that follows the OS.
- Phone check-ins are a real use case. Triage views must work on a narrow viewport, not just avoid breaking.
- There is no formal WCAG commitment on record. Status must never depend on colour alone: the result glyphs travel with the colour.
