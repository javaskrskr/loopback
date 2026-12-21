# Can another organizer run Loopback?

Loopback publishes its source under the [MIT license](LICENSE), an [OSI-approved license](https://opensource.org/license/mit). The earlier 7/12 checklist measured a mix of project practices and release tasks. It was never an open-source qualification score.

## Compare projects on observable practices

[GitHub community profiles](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/about-community-profiles-for-public-repositories) identify files that help new contributors. [Claper](https://github.com/ClaperCo/Claper) is a close comparison for self-hosted audience interaction. [Slidev](https://github.com/slidevjs/slidev) offers a useful example of contributor guidance and [versioned releases](https://github.com/slidevjs/slidev/releases). These examples are reference points, not certification requirements.

| What can a newcomer do? | Evidence for this beta |
| --- | --- |
| Read, change and redistribute the source | [MIT](LICENSE), [asset inventory](ASSETS.md), [lockfile](package-lock.json) |
| Start a demo without a key | [Node or Docker quickstart](README.md), synthetic [replay](src/data/demo-snapshot.json) |
| Report an issue and propose a fix | [Contribution guide](CONTRIBUTING.md), [code of conduct](CODE_OF_CONDUCT.md), [issue templates](.github/ISSUE_TEMPLATE/), [pull request template](.github/PULL_REQUEST_TEMPLATE.md) |
| Report a vulnerability privately | [Policy](SECURITY.md) and [GitHub reporting form](https://github.com/javaskrskr/loopback/security/advisories/new) |
| Inspect the results for a commit | [GitHub Actions](https://github.com/javaskrskr/loopback/actions/workflows/ci.yml) checks Node 22, Node 24 and the Docker replay |
| Choose and operate a version | [Release notes](CHANGELOG.md), [published tags](https://github.com/javaskrskr/loopback/releases), [deployment, rollback and data handling](AI_STUDIO.md) |

## What would show maturity over time?

- Track whether new contributors can reproduce the demo on a clean machine, get issues triaged and land patches. Review feedback on accessibility and both languages.
- Publish tested upgrades with compatibility notes and respond to security reports. A single beta cannot establish a maintenance history.
- Record actual event load, delivery and recovery results before promising capacity. Use the checks below for each release.

## Local verification

The baseline at [28f3f6d](https://github.com/javaskrskr/loopback/tree/28f3f6d36d16f012f7968708e9bfcc7421e4da677b63055de0b7ec019595ef5b) passed 22 tests in a fresh archive. The demo update passed 32 offline tests, the TypeScript and production builds, a replay server check and a Docker startup check. Browser rehearsals use separate local fixtures. They are outside the GitHub Actions suite.

### Rehearsal checklist for the redesign

1. Open a 31-page rehearsal PDF with four populated overview topics. On a 715 × 892 display, confirm the original 16:9 slide retains its proportions and page 32 shows four complete answers above the pager. The event PDF used for testing stays outside this repository.
2. Check the host projector, expanded English audience view and expanded Japanese audience view. At each size, inspect every group for clipping, verify all four answers are reachable and confirm paging within the overview leaves the deck on page 32.
3. Repeat at 320 × 568, 375 × 667, 393 × 852, 568 × 320, 640 × 480, 667 × 375, 740 × 888, 844 × 390, 1024 × 768, 1280 × 720, 1360 × 820 and 1920 × 1080. All 36 combinations passed in desktop Chrome with resized viewports.
4. In two independent browser sessions, open a room with a synthetic 10-page deck. Check moderation, question grouping, the automatic 11th page, independent language switching, PDF downloads, closing timer, deck edits, saved revisions and opt-in Build Pack generation. This run used simulated Google responses.

## Before relying on a large live event

Test the deployed configuration with synthetic attendees, measure queue delays and confirm that early questions still reach the closing overview. The current Redis inbox retains the latest 200 submissions. That limit counts submissions, not participants. Test real Cloud Tasks retries and delivery to a controlled mailbox separately. The checks above do not establish those outcomes.
