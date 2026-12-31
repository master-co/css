# Security policy

## Supported versions

| Version | Security fixes |
| --- | --- |
| 2.x | In a new release of the latest version |
| 1.x | None planned. Use 1.37.9 or later, which is safer with untrusted class names, until you [migrate to 2.x](https://css.master.co/guide/migration) |

Earlier 2.x versions and prereleases do not receive fixes of their own, so upgrade to the latest release to get one.

## Report a vulnerability

Please report it privately, not in a public issue, a discussion or on Discord.

1. Open the [Security tab](https://github.com/master-co/css/security) of this repository and choose
   **Report a vulnerability**.
2. If that button is not there, email [support@master.co](mailto:support@master.co) with `Security: Master CSS` in
   the subject.

Include the package and its version, the rendering mode, what an attacker controls and what they gain, and the
smallest input that shows it. A class name, a stylesheet or a page is enough; you do not need a full project.

English and Chinese are welcome. 可使用中文回報。

## What happens next

- We aim to answer within 14 days, and to say then whether we can reproduce the problem.
- We fix a confirmed vulnerability in a new release, and name it in the
  [release notes](https://github.com/master-co/css/releases) and a
  [security advisory](https://github.com/master-co/css/security/advisories) with credit to you, unless you would
  rather not be named.
- Please keep the details private until that release is out, or for 90 days after your report, whichever comes
  first. If you need to disclose earlier, tell us so we can warn users in time.

There is no bug bounty.

## What counts

Reports of these are welcome:

- A class name, stylesheet or page that makes Master CSS write markup or run a script, on the server or in the
  browser.
- Input that makes a build, a server or a browser hang or run out of memory.
- A tool, such as the CLI, the language server or the MCP server, that reads or writes files outside the project it
  was given, or runs code the documentation does not say it runs.
- A published package that differs from what this repository builds.

These are not vulnerabilities in Master CSS:

- Someone who can choose class names can style the page, as with the `style` attribute. Treat `class` in untrusted
  HTML the way you treat `style`: see
  [user-generated markup](https://css.master.co/guide/rendering-modes#user-generated-markup).
- A project's own stylesheets and configuration run with the trust of the project.
- An advisory for a development dependency that no published package installs.

## Verify a release

Every package is published from [GitHub Actions](https://github.com/master-co/css/actions/workflows/release.yml)
with [npm provenance](https://docs.npmjs.com/generating-provenance-statements), which links it to the commit and
workflow that built it. In a project that installed the packages:

```bash
npm audit signatures
```

The [security guide](https://css.master.co/guide/security) covers what runs in the browser, Content Security Policy
and what to check before you adopt Master CSS.
