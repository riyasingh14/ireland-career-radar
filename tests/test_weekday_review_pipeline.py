import unittest
from datetime import datetime, timezone
from career_radar.normalise import Skill
from career_radar.weekday_review_pipeline import run

class WeekdayReviewPipelineTests(unittest.TestCase):
    def test_one_fetch_no_false_review_or_description_in_inventory(self):
        calls = []
        def fetch(token):
            calls.append(token)
            return [{'id': 42, 'absolute_url': 'https://example.com/42', 'title': 'Data Analyst',
                     'location': {'name': 'Dublin, Ireland'}, 'content': '<p>SQL required</p>',
                     'updated_at': '2026-12-10T00:00:00Z'}]
        inventory, report = run([{'source_name': 'Example', 'board_token': 'example'}],
                                [Skill('sql', 'SQL', 'Data', ('sql',))], fetch=fetch,
                                now=datetime(2026, 12, 13, tzinfo=timezone.utc))
        self.assertEqual(calls, ['example'])
        self.assertNotIn('description_text', inventory['postings'][0])
        self.assertEqual(report['reviewed_count'], 0)
        self.assertFalse(report['review_gate_passed'])
        self.assertFalse(report['public_release_created'])
        self.assertFalse(report['source_permissions_checked'])

    def test_failed_feed_does_not_return_partial_output(self):
        def fetch(_):
            raise OSError('Unavailable')
        with self.assertRaises(OSError):
            run([{'source_name': 'Example', 'board_token': 'example'}], [], fetch=fetch)
