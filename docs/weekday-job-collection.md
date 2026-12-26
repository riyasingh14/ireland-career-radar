# Weekday employer job collection

The GitHub Actions workflow `Weekday employer job collection` requests the configured Greenhouse boards once per weekday, targeting 08:00 Europe/Dublin. Two UTC schedules accommodate daylight saving time; the workflow selects the scheduled time that maps to 08:00 in Dublin, even when the runner starts late. Weekends have no scheduled collection, so Monday's collection is approximately 72 hours after Friday's. GitHub may delay scheduled jobs. Manual runs can be started using Actions → Weekday employer job collection → Run workflow.

Each successful run uploads a metadata-only inventory, source counts and a review-readiness summary as an Actions artifact for 14 days. The runner saves full descriptions and deduplicated skill matches to Supabase. The review queue stays in memory. Actions artifacts exclude both descriptions and the review queue. The source update timestamp is the board's `updated_at`, not an asserted posting date. No full descriptions, candidate information, new public release, or deployment is included. Access to Actions artifacts follows repository permissions; do not treat them as private in a public repository. All configured boards must respond; a failed/empty run does not produce a new artifact. A job absent from a board is not independently verified as closed. Exact duplicate URLs are collapsed; other duplicate descriptions and location variants need review.

This workflow initiates collection, not an automatic website refresh. A reviewed dataset, permissions to display source material, release validation, appropriate storage, and a publication mechanism remain required before the live tools can use it. SmartRecruiters and Lever are not enabled in the current collection. Review source terms and scope before adding or redistributing material. See `docs/approved-release-runbook.md`.

## Prepare a private review

From the repository root, create a **new** ignored directory for each run:

```sh
PYTHONPATH=src python -m career_radar.prepare_weekday_review --output-dir data/processed/weekday-review-YYYY-MM-DD
PYTHONPATH=src python -m career_radar.weekday_release_check data/processed/weekday-review-YYYY-MM-DD
```

This separate operator step fetches full descriptions into local ignored files, extracts exact phrase evidence, and creates a dataset-bound review queue with blank labels. It does not upload those files or enable publication. The check reports the existing evaluation gate and does not invent review labels. Exact URL/content duplicates are removed; location variants, talent communities and source publication permissions still require review. The collection time is the start of the fetch, not the posting date. Do not copy old labels to a changed dataset.

The scheduled and manual Actions runs save descriptions to `career_radar_private` with an expiry 30 days after collection. The daily Supabase cleanup deletes expired descriptions. An unchanged description keeps its original expiry while that copy is active. Each skill is stored once per job and extraction version, and repeat collections preserve any review decisions. Use the approved-release runbook to publish reviewed data.

The workflow uses the `CAREER_RADAR_DATABASE_URL` Actions secret and verifies the database hostname and certificate against the PEM in `CAREER_RADAR_DATABASE_CA`. A failed collection or database write prevents the artifact upload. The private tables and daily cleanup are managed in Supabase.
