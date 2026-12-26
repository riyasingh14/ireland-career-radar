"""One-fetch weekday inventory and temporary review preparation, without publishing."""
from __future__ import annotations

import argparse
import csv
import json
from datetime import datetime, timezone
from pathlib import Path

from career_radar.greenhouse import approved_sources, fetch_board
from career_radar.normalise import load_taxonomy
from career_radar.prepare_weekday_review import prepare
from career_radar.validation import evaluate_review, review_dataset_fingerprint
from career_radar.weekday_collection import collect


def run(sources, taxonomy, fetch=fetch_board, now=None, store=None):
    start = now or datetime.now(timezone.utc)
    cache = {}
    def fetch_once(token):
        if token not in cache:
            cache[token] = fetch(token)
        return cache[token]
    inventory = collect(sources, fetch=fetch_once, now=start)
    jobs, evidence, queue, preparation = prepare(sources, taxonomy, fetch=fetch_once, now=start)
    evaluation = evaluate_review(queue)
    if evaluation['dataset_fingerprint'] != review_dataset_fingerprint(jobs, evidence):
        raise ValueError('Review queue does not match the collected data')
    if store is not None:
        store(sources, jobs, evidence, start)
    report = {'collection_time': preparation['collected_at'], 'status': 'unreviewed',
              'posting_count': len(jobs), 'skill_match_count': len(evidence),
              'review_queue_count': len(queue), 'reviewed_count': evaluation['reviewed_count'],
              'review_gate_passed': evaluation['publication_threshold_met'],
              'review_gate_reasons': evaluation['gate_reasons'],
              'source_permissions_checked': False, 'public_release_created': False,
              'note': 'Automated preparation only; full descriptions and review queue are not uploaded.'}
    return inventory, report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--sources', type=Path, default=Path('data/reference/greenhouse_sources.csv'))
    parser.add_argument('--taxonomy', type=Path, default=Path('data/reference/skills.csv'))
    parser.add_argument('--private-ingestion', action='store_true')
    args = parser.parse_args()
    store = None
    if args.private_ingestion:
        from career_radar.private_ingestion import store_collection
        store = store_collection

    from career_radar.verified_database import DatabaseFailure
    try:
        inventory, report = run(approved_sources(args.sources), load_taxonomy(args.taxonomy), store=store)
    except DatabaseFailure as error:
        raise SystemExit(str(error)) from None
    if store is not None:
        print(f"Saved private data for {report['posting_count']} jobs in Supabase.")
    args.output_dir.mkdir(parents=True, exist_ok=True)
    postings = inventory.pop('postings')
    with (args.output_dir / 'listings.csv').open('w', newline='', encoding='utf-8') as file:
        writer = csv.DictWriter(file, fieldnames=list(postings[0])); writer.writeheader(); writer.writerows(postings)
    (args.output_dir / 'summary.json').write_text(json.dumps({**inventory, 'unique_listings': len(postings)}, indent=2) + '\n')
    (args.output_dir / 'review-readiness.json').write_text(json.dumps(report, indent=2) + '\n')
    print(f"Collected {len(postings)} listings; {report['skill_match_count']} unreviewed skill matches; no public release created.")


if __name__ == '__main__':
    main()
