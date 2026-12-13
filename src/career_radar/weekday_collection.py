"""Collect a metadata-only Greenhouse review inventory; never publish a release."""
from __future__ import annotations

import argparse
import csv
import json
from datetime import datetime, timezone
from pathlib import Path

from career_radar.greenhouse import approved_sources, fetch_board, normalise_greenhouse_job
from career_radar.normalise import classify_role, geography_group


def collect(sources, fetch=fetch_board, now=None):
    start = now or datetime.now(timezone.utc)
    if start.tzinfo is None:
        raise ValueError('Collection time must include timezone')
    if not sources:
        raise ValueError('No configured Greenhouse boards')
    rows = {}
    counts = []
    for source in sources:
        jobs = fetch(source['board_token'])  # Fail the entire run if a source fails.
        found = 0
        for job in jobs:
            record = normalise_greenhouse_job(job, source['source_name'])
            if geography_group(record['location_text']) == 'Outside scope / unknown':
                continue
            url = record['canonical_url']
            if not url.startswith('https://') or not record['title']:
                raise ValueError('Invalid source job metadata')
            row = {'source': source['source_name'], 'source_job_id': record['source_job_id'],
                   'title': record['title'], 'employer': record['employer_name'],
                   'location': record['location_text'], 'role': classify_role(record['title'])[0] or 'Unclassified',
                   'original_url': url, 'source_updated_at': str(job.get('updated_at') or '')}
            if url in rows and rows[url] != row:
                raise ValueError('Conflicting records share a source URL')
            rows[url] = row
            found += 1
        counts.append({'source': source['source_name'], 'ireland_listings': found})
    if not rows:
        raise ValueError('No eligible Ireland postings; refusing empty inventory')
    return {'status': 'unreviewed', 'publish_allowed': False,
            'collected_at': start.astimezone(timezone.utc).isoformat(),
            'source_counts': counts, 'postings': sorted(rows.values(), key=lambda row: row['original_url'])}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sources', type=Path, default=Path('data/reference/greenhouse_sources.csv'))
    parser.add_argument('--output-dir', type=Path, required=True)
    args = parser.parse_args()
    result = collect(approved_sources(args.sources))
    args.output_dir.mkdir(parents=True, exist_ok=True)
    postings = result.pop('postings')
    (args.output_dir / 'summary.json').write_text(json.dumps({**result, 'unique_listings': len(postings)}, indent=2) + '\n')
    with (args.output_dir / 'listings.csv').open('w', newline='', encoding='utf-8') as file:
        writer = csv.DictWriter(file, fieldnames=list(postings[0]))
        writer.writeheader()
        writer.writerows(postings)
    print(f"Collected {len(postings)} listings from {len(result['source_counts'])} sources; unreviewed and not published.")


if __name__ == '__main__':
    main()
