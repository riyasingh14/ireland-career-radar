# Weekday employer job collection

The GitHub Actions workflow `Weekday employer job collection` requests the configured Greenhouse boards once per weekday, targeting 08:00 Europe/Dublin. Two UTC schedules accommodate daylight saving time; the Dublin-hour check selects one. Weekends have no scheduled collection, so Monday's collection is approximately 72 hours after Friday's. GitHub may delay scheduled jobs. Manual runs can be started using Actions → Weekday employer job collection → Run workflow.

Each successful run uploads a metadata-only inventory, source counts and a review-readiness summary as an Actions artifact for 14 days. The runner temporarily processes full descriptions and a blank review queue in memory; neither is uploaded or retained by this workflow. The source update timestamp is the board's `updated_at`, not an asserted posting date. No full descriptions, candidate information, new public release, or deployment is included. Access to Actions artifacts follows repository permissions; do not treat them as private in a public repository. All configured boards must respond; a failed/empty run does not produce a new artifact. A job absent from a board is not independently verified as closed. Exact duplicate URLs are collapsed; other duplicate descriptions and location variants need review.

This workflow initiates collection, not an automatic website refresh. A reviewed dataset, permissions to display source material, release validation, appropriate storage, and a publication mechanism remain required before the live tools can use it. SmartRecruiters and Lever are not enabled in the current collection. Review source terms and scope before adding or redistributing material. See `docs/approved-release-runbook.md`.

## Prepare a private review

From the repository root, create a **new** ignored directory for each run:

```sh
PYTHONPATH=src python -m career_radar.prepare_weekday_review --output-dir data/processed/weekday-review-YYYY-MM-DD
PYTHONPATH=src python -m career_radar.weekday_release_check data/processed/weekday-review-YYYY-MM-DD
```

This separate operator step fetches full descriptions into local ignored files, extracts exact phrase evidence, and creates a dataset-bound review queue with blank labels. It does not upload those files or enable publication. The check reports the existing evaluation gate and does not invent review labels. Exact URL/content duplicates are removed; location variants, talent communities and source publication permissions still require review. The collection time is the start of the fetch, not the posting date. Do not copy old labels to a changed dataset.

The scheduled Actions workflow only retains metadata and an aggregate readiness report. There is no automatic human review, durable private full-text storage, approved-release generation or automatic replacement of a deployed release. Use the approved-release runbook after all its requirements are met. Do not point the live site at an expired release or treat the metadata inventory as a reviewed skills snapshot.

Manual workflow runs also perform a read-only PostgreSQL connection check using the
`CAREER_RADAR_DATABASE_URL` Actions secret and the provider's PEM certificate in
`CAREER_RADAR_DATABASE_CA`. The check requires TLS certificate and hostname
verification against that CA. Download the Supabase certificate from the SSL
Configuration section of the project's Database Settings page.
Connection details and database errors are not printed. Scheduled runs do not
perform the connection check.
