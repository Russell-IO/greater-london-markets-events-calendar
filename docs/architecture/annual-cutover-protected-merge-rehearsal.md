# Protected merge rehearsal — owner-reviewed procedure

This is a proposed rehearsal, not proof that the dedicated GitHub App can merge through production protections. Do not run a synthetic PR against production main. Do not weaken, bypass, or temporarily disable the production ruleset.

## Isolated target

Use a uniquely named nonproduction rehearsal base and candidate branch (for example ops/cutover-merge-drill-<run-id>-base and -candidate) in an owner-approved isolated rehearsal repository, or in this repository only if all existing deployment integrations are proven not to publish from either branch. The rehearsal repository must reproduce the relevant main rules: required named checks and integration identity, strict up-to-date requirement, pull request review requirements if configured, allowed squash method, no bypass actors, no direct push. A separate repository requires an explicit owner decision and a separately scoped installation of the same App. It does not establish the production installation's exact permissions; production preflight still required.

## Verification sequence

1. Capture current production main SHA, ruleset identity/configuration and both hosted deployment identities. Confirm arming absent. Record all inputs and evidence.
2. Create the isolated base and candidate with a harmless synthetic test file; never change public calendar configuration. Protect the base before any test merge. Ensure the App cannot bypass protections.
3. Open PR with App token and verify actual PR actor, exact head/base, expected one-file diff and real Actions checks. An early merge attempt before required checks pass must be rejected. Do not fake a passing check.
4. Once required checks pass on the exact head and base, use the same non-admin squash API as the production writer, pinned to the expected head SHA. Verify the result and independently read the actual single-parent merge commit and diff. A stale head must be rejected in an isolated separate negative case.
5. Reconcile a simulated lost response by reading the recorded PR and merge commit. Do not repeat the merge if already merged.
6. Record outcome, workflow run and job identities, required checks and actor, PR and merge SHA, ruleset configuration, negative cases and cleanup. Delete only uniquely owned rehearsal branches after verifying identities, or retain for investigation on failure. Recheck production main and hosted identities; if they changed during rehearsal, investigate before claiming isolation.
7. Repeat the production read-only permissions preflight and final candidate preview rehearsal against the actual production repository. No synthetic test PR is to be merged into production main.

## Blockers

The owner must choose the isolated target and approve its protection/deployment configuration. A protected merge rehearsal cannot honestly be marked passed until the App installation exists and the actual isolated merge and negative checks are recorded. No repository or ruleset was created or changed for this proposed procedure.

## Preferred same-repository target (owner direction, 12 December)

Use the fixed base `ops/cutover-merge-rehearsal` and unique candidate branches only after the isolation review. The normal build-test-lint and annual-metadata-provenance workflows run for PRs to this exact base as well as main; the Pages deploy job remains restricted to pushes to main. Do not create the base until the workflow change is merged. Create the base from reviewed main, then have the owner create an active branch-specific ruleset before any candidate or merge. Mirror production ruleset 28251953: no bypass actors, deletion/non-fast-forward protection, strict required checks build-test-lint and annual-metadata-provenance, both GitHub Actions integration 15368. Verify actual rule configuration before proceeding. Do not modify main ruleset.

Workflow audit: production Pages deployment is main-push-only; Cloudflare production/preview command migrations, cutover execution/initialization, release preparation and strict production verification are restricted to main. Other PR research/check workflows have path filters; use only a harmless synthetic file, never workflow/config/data changes in drill candidates. Cloudflare external integration may publish isolated previews: confirm production branch main, preview command and both actual production identities before and after; a preview is not production. Do not claim isolation based on GitHub YAML alone. If any integration can publish production from the drill base or candidate, stop and reconsider separate repository. A test-branch ruleset is not proof of main equivalence; record differences. Retain protected base after drill rather than weaken deletion protection just to clean up.

The workflow trigger change is preparation only, not a passed merge rehearsal. The owner still needs to configure and approve the exact rehearsal ruleset; the live App drill must prove real required-check refusal, stale head refusal, protected squash and lost-response reconciliation. No real cutover or arming.
