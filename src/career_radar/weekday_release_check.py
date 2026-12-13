"""Check a private weekday review against the existing release gate; never publish."""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path

from career_radar.validation import evaluate_review, review_dataset_fingerprint, review_matches_dataset


def read_csv(path):
    with path.open(newline='', encoding='utf-8') as file:
        return list(csv.DictReader(file))


def check(directory):
    jobs = read_csv(directory / 'jobs.csv')
    evidence = read_csv(directory / 'evidence.csv')
    queue = read_csv(directory / 'review_queue.csv')
    result = evaluate_review(queue)
    expected = review_dataset_fingerprint(jobs, evidence)
    matches = result['dataset_fingerprint'] == expected
    # An evaluation alone cannot establish source terms or an approved release.
    return {'postings': len(jobs), 'skill_matches': len(evidence),
            'reviewed': result['reviewed_count'], 'review_required': 100,
            'precision_pct': result['precision_pct'] if result['reviewed_count'] else None,
            'review_matches_dataset': matches,
            'review_gate_passed': matches and review_matches_dataset(result, jobs, evidence),
            'review_gate_reasons': result['gate_reasons'],
            'remaining_release_requirements': ['Confirm collection and public display permissions for each source.',
                                               'Check duplicates, geography and content.',
                                               'Prepare and verify a release under the approved-release runbook.'],
            'public_release_created': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    print(json.dumps(check(args.directory), indent=2))


if __name__ == '__main__':
    main()
