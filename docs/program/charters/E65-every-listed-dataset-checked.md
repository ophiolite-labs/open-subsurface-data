## E65 Every listed dataset is checked, and as many as honestly possible give a direct download — CHARTERED 2 Dec 2026 (Records + Kernel, small steps; strategy only for a verifier change; no Codex round for records)

Authority: owner ruling of 2 Dec 2026 (OSD-D49): "we need to ensure all these are checked and if not
then not list them. once checked each dataset gives either a direct download link or the link so
that the user can click through and download themselves." Planner's sizing request in
`~/.local/share/osd-program/inbox/findings-2026-12-02-owner-paper-evening.md`.

**Outcome.** The number of datasets that are not listed goes down for true reasons (the record's
address was wrong, the publisher moved, a timeout was ours), and the number that give a direct
download goes up where the publisher really publishes file addresses. Nothing is listed or called
direct that our checks did not reach.

**Context today (live catalogue of 2 Dec, 237 datasets; the lane re-counts).** L0: 24 (13 answer a
browser but refuse our checker; the others are timeouts, DNS failures and errors). L1: 124, of
which the planner counts 81 that stop only because no file address is published to us, nine
without a licence address, and some whose listing reader stops. L2 and above: 89. Six "origin
dead" issues (#126 to #131) are open from the 1 Dec verify run.

**The design the charter fixes.**

1. *First a table, before any edit* (`docs/program/evidence/e65/survey.md`, from the last verify
   run's results and the records, no new network): for each of the 24 and the 124: why it stops
   (the catalogue's `reason`, verbatim), and a verdict from a closed list: record fix (wrong or
   moved address, named); file address exists and can be recorded (where: the publisher's page or
   listing); listing reader stops (which, why); licence address missing; publisher publishes no
   file address (a true click-through, stays "At the publisher"); refuses our checker (waits for
   the OSD-D49 open question); gone. The table's sums answer the planner's question: how many of
   the 124 can honestly become direct, and how many of the 24 can be listed.
2. *Then record fixes in batches by verdict and publisher*, each batch a pull request: publisher
   facts only (addresses, the licence address), each checked by `osd verify <ids>` run by the lane
   for those ids (the network run AGENTS.md names), the before and after level per record in the
   pull request. A record is never edited to pass: an address is recorded because the publisher
   publishes it.
3. *Reader changes are separate and small:* a listing reader that stops on a publisher's form gets
   its own pull request with a fixture of that form (kernel; a short strategy note in the pull
   request; no schema change).
4. *What does not move is said:* the survey keeps a final section, updated per batch: still not
   listed and why; still at the publisher and why.
5. *Records of E63's 21 map-layer datasets are not touched while E63 is open* (two lanes never
   share a path); they are listed in the survey with their verdict and done after.

**Acceptance.**

1. The survey table exists with a verdict for all 148 datasets and the sums stated.
2. Each batch: the before and after level of every record it names, from the lane's verify run;
   no record gains a level, checksum or "verified" word; `make check` green.
3. After the last batch: the live counts (direct / at the publisher / not listed) beside the
   2 Dec counts, with every remaining not-listed dataset's reason.
4. A reader change has a fixture test that fails without it.

**Out of scope.** The rule for publishers that refuse our checker (OSD-D49 open question; H1's
browser probe is the code that exists); deposits (E41); the page (E56); schema changes.

**Stop rules.** If a publisher's terms or robots rules forbid the read a fix needs, the verdict is
"stays", with the rule quoted. If more than a handful of requests per publisher are needed, use the
verify workflow by id list through the supervisor instead of local runs.

**Ownership.** Records lane with small kernel steps. Paths: `records/**` except the records E63
names while it is open; `src/osd/verifier/**` (listing readers and `samples.yaml`, only for design
3, announced per pull request), their tests and fixtures, `docs/program/evidence/e65/**`,
`changes/**` (new files).
