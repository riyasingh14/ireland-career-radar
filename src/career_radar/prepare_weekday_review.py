"""Prepare private, unreviewed Greenhouse skill evidence for a release review.

This never uploads job text, creates human labels, approves permissions or publishes.
"""
from __future__ import annotations

import argparse
import csv
import json
from datetime import datetime, timezone
from pathlib import Path

from career_radar.greenhouse import approved_sources, fetch_board, normalise_greenhouse_job
from career_radar.normalise import classify_role, classify_work_pattern, deduplication_key, extract_skills, geography_group, load_taxonomy
from career_radar.validation import build_review_queue


def prepare(sources, taxonomy, fetch=fetch_board, now=None):
    start = now or datetime.now(timezone.utc)
    if start.tzinfo is None or not sources:
        raise ValueError('A timezone-aware collection time and sources are required')
    jobs, evidence, seen_urls, seen_content = [], [], set(), set()
    for source in sources:
        for item in fetch(source['board_token']):
            job = normalise_greenhouse_job(item, source['source_name'])
            if geography_group(job['location_text']) == 'Outside scope / unknown':
                continue
            if not job['description_text'] or not job['canonical_url'].startswith('https://'):
                raise ValueError('Source returned missing description or invalid URL')
            identity = deduplication_key(job['title'], job['employer_name'], job['location_text'], job['description_text'])
            if job['canonical_url'] in seen_urls or identity in seen_content:
                continue
            seen_urls.add(job['canonical_url']); seen_content.add(identity)
            # Greenhouse updated_at is not the original posting date.
            job.update(posted_at='', source_name=source['source_name'],
                       role_name=classify_role(job['title'])[0] or 'Unclassified',
                       work_pattern=classify_work_pattern(job['description_text']))
            jobs.append(job)
            evidence.extend({'canonical_url': job['canonical_url'], **row} for row in extract_skills(job['description_text'], taxonomy))
    if not jobs or not evidence:
        raise ValueError('Insufficient collected data for review')
    queue = build_review_queue(jobs, evidence, sample_size=120, seed=42)
    return jobs, evidence, queue, {'collected_at': start.astimezone(timezone.utc).isoformat(),
                                    'posting_count': len(jobs), 'evidence_count': len(evidence),
                                    'review_queue_count': len(queue), 'status': 'unreviewed',
                                    'publish_allowed': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--sources', type=Path, default=Path('data/reference/greenhouse_sources.csv'))
    parser.add_argument('--taxonomy', type=Path, default=Path('data/reference/skills.csv'))
    args = parser.parse_args()
    # Avoid accidental overwrite of an existing collection and its review labels.
    args.output_dir.mkdir(parents=True, exist_ok=False)
    jobs, evidence, queue, summary = prepare(approved_sources(args.sources), load_taxonomy(args.taxonomy))
    for name, rows in [('jobs', jobs), ('evidence', evidence), ('review_queue', queue)]:
        with (args.output_dir / (name + '.csv')).open('w', newline='', encoding='utf-8') as file:
            writer = csv.DictWriter(file, fieldnames=list(rows[0])); writer.writeheader(); writer.writerows(rows)
    (args.output_dir / 'summary.json').write_text(json.dumps(summary, indent=2) + '\n')
    print(json.dumps(summary))


if __name__ == '__main__':
    main()
