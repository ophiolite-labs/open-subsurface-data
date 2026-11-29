# Site fixture: one verification per reason class (E27)

`verification/` holds one verification/4 document per reason class the map and the status page show:
no listing published (open, and registration), a listing that names no file, robots.txt disallowing the
listing, blocked by OSD-D20 (answers a browser, not the verifier) and by OSD-D9 (challenge page), a dead
origin, L2 and L3. Every other record stays "never verified". Modelled on the stored results of run
39964480446 and the H1 branch run; hand-written, validated by `tests/test_build.py`.
`tests/site/site.test.mjs` builds records.json from these with `osd.build` and serves it in place of the
built one.

# Old links (E53)

`old-links.txt` holds ten hashes shared before the shop became the front page; `old-links.expected.json`
is what the old front page listed for each (ids in list order, the open detail, the picked datasets) and
the catalogue's ids at the time, recorded once on 29 Nov 2026 by `docs/program/evidence/e53/record-old-links.mjs`
over `make build`. The front page's test compares against it on the ids of that catalogue, so a record
added later does not break it.
