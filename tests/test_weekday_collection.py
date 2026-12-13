import unittest
from datetime import datetime, timezone

from career_radar.weekday_collection import collect

SOURCES = [{'source_name': 'Example', 'board_token': 'example'}]


def job(job_id='12', location='Dublin, Ireland'):
    return {'id': job_id, 'absolute_url': f'https://jobs.example.com/{job_id}',
            'title': 'Data Analyst', 'location': {'name': location},
            'content': '<p>SQL &amp; Python</p>', 'updated_at': '2026-12-10T12:00:00Z'}


class WeekdayCollectionTests(unittest.TestCase):
    def test_metadata_only_preserves_real_update_date_and_filters_locations(self):
        data = collect(SOURCES, fetch=lambda _: [job(), job('13', 'Belfast, Northern Ireland')],
                       now=datetime(2026, 12, 13, tzinfo=timezone.utc))
        self.assertEqual(len(data['postings']), 1)
        self.assertEqual(data['postings'][0]['role'], 'Data Analyst')
        self.assertEqual(data['postings'][0]['source_updated_at'], '2026-12-10T12:00:00Z')
        self.assertNotIn('description_text', data['postings'][0])
        self.assertFalse(data['publish_allowed'])

    def test_source_error_and_empty_results_fail_closed(self):
        def fail(_):
            raise OSError('source unavailable')
        with self.assertRaises(OSError):
            collect(SOURCES, fetch=fail)
        with self.assertRaises(ValueError):
            collect(SOURCES, fetch=lambda _: [])

    def test_conflicting_duplicate_url_is_rejected(self):
        other = job()
        other['title'] = 'Data Scientist'
        with self.assertRaises(ValueError):
            collect(SOURCES, fetch=lambda _: [job(), other])
