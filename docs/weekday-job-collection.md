# Weekday employer job collection

The GitHub Actions workflow `Weekday employer job collection` requests the configured Greenhouse boards once per weekday, targeting 08:00 Europe/Dublin. Two UTC schedules accommodate daylight saving time; the workflow selects the scheduled time that maps to 08:00 in Dublin, even when the runner starts late. Weekends have no scheduled collection, so Monday's collection is approximately 72 hours after Friday's. GitHub may delay scheduled jobs. Manual runs can be started using Actions → Weekday employer job collection → Run workflow.

Each successful run uploads a metadata-only inventory, source counts and a review-readiness summary as an Actions artifact for 14 days. The runner saves full descriptions and deduplicated skill matches to Supabase. The review queue stays in memory. Actions artifacts exclude both descriptions and the review queue. The source update timestamp is the board's `updated_at`, not an asserted posting date. No full descriptions, candidate information, new public release, or deployment is included. Access to Actions artifacts follows repository permissions; do not treat them as private in a public repository. All configured boards must respond; a failed/empty run does not produce a new artifact. A job absent from a board is not independently verified as closed. Exact duplicate URLs are collapsed; other duplicate descriptions and location variants need review.

This workflow initiates collection, not an automatic website refresh. A reviewed dataset, permissions to display source material, release validation, appropriate storage, and a publication mechanism remain required before the live tools can use it. SmartRecruiters and Lever are not enabled in the current collection. Review source terms and scope before adding or redistributing material. See `docs/approved-release-runbook.md`.

## Prepare a private review

Use the latest saved Supabase collection as the input for review. The exporter
uses the newest unexpired saved description for each job in that collection,
skips sources with private collection disabled, and regenerates the exact
matched phrases and context against the current taxonomy. The review queue
has blank labels and is bound to the exported jobs and evidence.

From a private local checkout, install the database client into your existing
virtual environment and provide the same connection URI and CA used by Actions.
On macOS, the hidden prompt below keeps the URI out of shell history. Adjust
the CA filename and choose a new output directory for each batch.

```sh
.venv/bin/python -m pip install -r requirements-sql.txt
printf 'Supabase session pooler URI: '
read -rs CAREER_RADAR_DATABASE_URL
printf '\n'
CAREER_RADAR_DATABASE_CA=$(cat ~/Downloads/prod-ca-2021.crt)
export CAREER_RADAR_DATABASE_URL CAREER_RADAR_DATABASE_CA
PYTHONPATH=src .venv/bin/python -m career_radar.prepare_supabase_review --output-dir data/processed/supabase-review
unset CAREER_RADAR_DATABASE_URL CAREER_RADAR_DATABASE_CA
```

Upload `review_queue.csv` to the [local review workbench](human-review-workbench.md).
Keep the exported files and any labelled copies private. They are outside the
database cleanup, so delete copies containing source descriptions or excerpts by
the earliest expiry in `summary.json`. To score the finished review, replace the
batch's queue with the labelled CSV and run
`PYTHONPATH=src .venv/bin/python -m career_radar.weekday_release_check data/processed/supabase-review`.

In GitHub Actions, the manual **Verify a private review batch from Supabase** option
checks the same export and its dataset fingerprint. That run removes its temporary
files and reports only counts. It does not upload a review CSV.

The scheduled and manual Actions runs save descriptions to `career_radar_private` with an expiry 30 days after collection. The daily Supabase cleanup deletes expired descriptions. When a current Greenhouse posting is observed again and its latest description has at most ten days left, the collector saves a fresh copy. The older copy keeps its original expiry, and each fresh copy expires 30 days after its own collection. Repeated collections outside this window reuse the latest unchanged copy. Each skill is stored once per job and extraction version, and repeat collections preserve any review decisions. Use the approved-release runbook to publish reviewed data.

For a release, pass `--expires-through` followed by the proposed publication end
as an ISO timestamp with a timezone, such as `2027-02-08T23:59:59Z`. The exporter
selects only jobs whose latest saved description covers that date and stops
before writing files if the selection has fewer than 100 extracted matches.

The workflow uses the `CAREER_RADAR_DATABASE_URL` Actions secret and verifies the database hostname and certificate against the PEM in `CAREER_RADAR_DATABASE_CA`. A failed collection or database write prevents the artifact upload. The private tables and daily cleanup are managed in Supabase.
