# AGENTS.md: conventions for anyone (or any agent) changing this repository

- `make check` is the gate, offline, under two minutes. If it is green and the pull request
  names what a user can do afterwards, it merges. Do not add stations to it.
- Records state publisher facts; tools state verification facts. Never write a level, a
  checksum or a "verified" word into a record.
- Schemas are contracts. A change to `schema/*.json` is a kernel change: bump the `$id`
  version, keep a test that the old files still validate, name the change in the PR title.
- The site is surface: one HTML, one JS, one CSS, no build step, no framework. Deletable modules,
  never migrations. A screenshot is its proof.
- Network only in `osd verify`, the `verify` workflow (which also runs weekly by timer, OSD-D45: `verify-weekly` dispatches it on main), the one page `osd new <url>` reads for a title (`--title` skips it), `osd get <manifest>`, which is intentional retrieval by the person running it, and `osd.get(<id>)`, the same retrieval called from Python, which reads only the catalogue's `records.json`, the chosen dataset's `collection.json` and its files, never at import (E49), and `osd mirror put`, which copies eligible origins into the mirror (run by the verify workflow on main, or by a maintainer), and `osd mirror deposit` and `osd mirror put-derived`, which upload files already on the machine to the mirror store and reach nothing else (E41), and `osd areas read <cc>`, which reads the named regulators' public licence layers into `areas/licence/` (run by the `areas` workflow, which also pushes the branch `areas-read` and comments on a standing issue so that the supervisor opens the pull request, and comments on a country's standing issue when its read is refused, never main; or by a maintainer) (E51), and `osd tops read <cc>`, which reads the named regulator's public stratigraphy tables into `tops/` (run by the `tops` workflow, which pushes the branch `tops-read` and comments on a standing issue so that the supervisor opens the pull request, never main; or by a maintainer) (E59), and `osd.ask(...)`, `osd ask` and `osd mcp`, which, given a URL root (the default, the published `data/tables/`), read only the tables' header documents and the files those name, at the person's call, never at import (E60). Tests inject a fetcher or transport.
- Lanes claim paths in `docs/program/CLAIMS.md` before they start; two open lanes never share a
  path. Branch names are `e<nn>-<slug>`; one squash merge per lane.
- A lane that changes what a person can do adds one file `changes/<YYYY-MM-DD>-<slug>.yaml` (`date`, `title`:
  one plain sentence of what they can now do, `link`: where on the site to see it, `pr`) in its pull
  request; `changes/**` is append-only and a new file there needs no row in CLAIMS.
- Program state lives in `docs/program/PROGRAM.md` (queue), `docs/program/charters/` (what each
  epic must achieve) and `docs/program/DECISIONS.md` (open questions for the owner).
- Keep the conversation small: read the lines you need, write results to files, brief by reference.
