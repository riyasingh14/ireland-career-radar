import unittest
from datetime import datetime, timezone
from career_radar.normalise import Skill
from career_radar.prepare_weekday_review import prepare

SOURCES = [{'source_name': 'Example', 'board_token': 'example'}]
TAXONOMY = [Skill('sql', 'SQL', 'Data', ('sql',))]


def posting():
    return {'id': 42, 'absolute_url': 'https://example.com/42', 'title': 'Data Analyst',
            'location': {'name': 'Dublin, Ireland'}, 'content': '<p>SQL &amp; SQL required.</p>',
            'updated_at': '2026-12-10T00:00:00Z'}


class PrepareWeekdayReviewTests(unittest.TestCase):
    def test_real_text_deduplicated_and_never_approved(self):
        jobs, evidence, review, summary = prepare(SOURCES, TAXONOMY, fetch=lambda _: [posting(), posting()], now=datetime(2026, 12, 13, tzinfo=timezone.utc))
        self.assertEqual(len(jobs), 1)
        self.assertEqual(len(evidence), 1)
        self.assertEqual(jobs[0]['posted_at'], '')
        self.assertEqual(evidence[0]['source_phrase'], 'SQL')
        self.assertEqual(review[0]['reviewer_label'], '')
        self.assertFalse(summary['publish_allowed'])

    def test_source_failure_prevents_partial_release(self):
        def fail(_):
            raise OSError('feed failed')
        with self.assertRaises(OSError):
            prepare(SOURCES, TAXONOMY, fetch=fail)

    def test_empty_descriptions_are_rejected(self):
        item = posting(); item['content'] = ''
        with self.assertRaises(ValueError):
            prepare(SOURCES, TAXONOMY, fetch=lambda _: [item])

class WeekdayReleaseCheckTests(unittest.TestCase):
    def test_unreviewed_queue_is_not_publishable(self):
        import csv
        import tempfile
        from pathlib import Path
        from career_radar.weekday_release_check import check
        jobs, evidence, queue, _ = prepare(SOURCES, TAXONOMY, fetch=lambda _: [posting()], now=datetime(2026, 12, 13, tzinfo=timezone.utc))
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            for name, rows in [('jobs', jobs), ('evidence', evidence), ('review_queue', queue)]:
                with (directory / (name + '.csv')).open('w', newline='') as file:
                    writer = csv.DictWriter(file, fieldnames=list(rows[0])); writer.writeheader(); writer.writerows(rows)
            result = check(directory)
            self.assertTrue(result['review_matches_dataset'])
            self.assertEqual(result['reviewed'], 0)
            self.assertIsNone(result['precision_pct'])
            self.assertFalse(result['review_gate_passed'])
            self.assertFalse(result['public_release_created'])
