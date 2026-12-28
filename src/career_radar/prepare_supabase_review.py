"""Build a private review batch from the latest saved Supabase collection."""

import argparse
from datetime import timezone
from pathlib import Path

from career_radar.normalise import classify_work_pattern, extract_skills, load_taxonomy
from career_radar.prepare_weekday_review import build_batch, write_batch
from career_radar.review_workspace import load_queue_csv
from career_radar.verified_database import DatabaseFailure, connect
from career_radar.weekday_release_check import check


def prepare(taxonomy):
    with connect() as connection, connection.cursor() as cursor:
        cursor.execute("SET TRANSACTION READ ONLY")
        cursor.execute("""
            WITH latest_collection AS (
                SELECT max(last_seen_at) AS collected_at FROM career_radar_private.job
            )
            SELECT job.source_job_id, job.canonical_url, job.title, job.employer,
                   job.location, source.source_name, job.role_name, description.description_text,
                   description.collected_at, description.expires_at, latest_collection.collected_at
            FROM latest_collection
            JOIN career_radar_private.job AS job ON job.last_seen_at = latest_collection.collected_at
            JOIN career_radar_private.source AS source ON source.source_id = job.source_id
            JOIN LATERAL (
                SELECT description_text, collected_at, expires_at
                FROM career_radar_private.job_description
                WHERE job_id = job.job_id AND expires_at > transaction_timestamp()
                ORDER BY collected_at DESC, description_id DESC
                LIMIT 1
            ) AS description ON true
            WHERE source.collection_allowed
            ORDER BY job.canonical_url
        """)
        rows = cursor.fetchall()
    if not rows:
        raise ValueError("The latest collection has no permitted, unexpired descriptions.")

    jobs, evidence = [], []
    for (source_job_id, url, title, employer, location, source_name, role_name,
         description, description_collected_at, expires_at, collected_at) in rows:
        jobs.append({
            'source_job_id': source_job_id, 'canonical_url': url, 'title': title,
            'employer_name': employer, 'location_text': location, 'source_name': source_name,
            'role_name': role_name, 'description_text': description, 'posted_at': '',
            'work_pattern': classify_work_pattern(description),
            'description_collected_at': description_collected_at.astimezone(timezone.utc).isoformat(),
            'description_expires_at': expires_at.astimezone(timezone.utc).isoformat(),
        })
        evidence.extend({'canonical_url': url, **row} for row in extract_skills(description, taxonomy))

    jobs, evidence, queue, summary = build_batch(jobs, evidence, collected_at)
    summary['earliest_description_expiry'] = min(row['description_expires_at'] for row in jobs)
    return jobs, evidence, queue, summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--taxonomy', type=Path, default=Path('data/reference/skills.csv'))
    parser.add_argument('--output-dir', type=Path, required=True)
    args = parser.parse_args()
    try:
        batch = prepare(load_taxonomy(args.taxonomy))
        write_batch(args.output_dir, *batch)
        load_queue_csv((args.output_dir / 'review_queue.csv').read_bytes())
        result = check(args.output_dir)
        if not result['review_matches_dataset'] or result['reviewed']:
            raise ValueError("Review batch did not pass the lineage check.")
    except (DatabaseFailure, ValueError) as error:
        raise SystemExit(str(error)) from None
    summary = batch[-1]
    print(f"Prepared a private batch of {summary['review_queue_count']} unreviewed matches "
          f"from {summary['posting_count']} saved jobs. Dataset fingerprint verified.")


if __name__ == '__main__':
    main()
