"""Store Greenhouse descriptions and skill matches in private PostgreSQL tables."""

import hashlib
from datetime import timedelta, timezone

from career_radar.verified_database import DatabaseFailure, connect


def store_collection(sources, jobs, evidence, collected_at):
    collected_at = collected_at.astimezone(timezone.utc)
    expires_at = collected_at + timedelta(days=30)
    # Leave time to review freshly observed ads before the previous copies expire.
    refresh_by = collected_at + timedelta(days=10)
    with connect() as connection, connection.cursor() as cursor:
        source_ids = {}
        for source in sorted(sources, key=lambda row: row['source_name']):
            cursor.execute("""
                INSERT INTO career_radar_private.source
                    (source_name, source_home_url, terms_reviewed_on, collection_allowed)
                VALUES (%s, %s, %s, true)
                ON CONFLICT (source_name) DO NOTHING
            """, (source['source_name'], source['source_home_url'], source['terms_checked_on']))
            cursor.execute("""
                SELECT source_id, collection_allowed
                FROM career_radar_private.source WHERE source_name = %s
                FOR SHARE
            """, (source['source_name'],))
            source_id, allowed = cursor.fetchone()
            if not allowed:
                raise DatabaseFailure("A configured source has private collection disabled.")
            source_ids[source['source_name']] = source_id

        job_ids = {}
        for job in sorted(jobs, key=lambda row: (row['source_name'], row['source_job_id'])):
            cursor.execute("""
                INSERT INTO career_radar_private.job AS stored
                    (source_id, source_job_id, canonical_url, title, employer,
                     location, role_name, first_seen_at, last_seen_at)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (source_id, source_job_id) DO UPDATE SET
                    canonical_url = EXCLUDED.canonical_url, title = EXCLUDED.title,
                    employer = EXCLUDED.employer, location = EXCLUDED.location,
                    role_name = EXCLUDED.role_name,
                    first_seen_at = least(stored.first_seen_at, EXCLUDED.first_seen_at),
                    last_seen_at = greatest(stored.last_seen_at, EXCLUDED.last_seen_at)
                RETURNING job_id
            """, (source_ids[job['source_name']], job['source_job_id'], job['canonical_url'],
                  job['title'], job['employer_name'], job['location_text'], job['role_name'],
                  collected_at, collected_at))
            job_id = cursor.fetchone()[0]
            job_ids[job['canonical_url']] = job_id

            # The job upsert locks this job until commit, serializing description inserts.
            description = job['description_text']
            digest = hashlib.sha256(description.encode('utf-8')).hexdigest()
            cursor.execute("""
                INSERT INTO career_radar_private.job_description
                    (job_id, description_text, collected_at, expires_at, description_sha256)
                SELECT %s, %s, %s, %s, %s
                WHERE NOT EXISTS (
                    SELECT 1 FROM (
                        SELECT description_sha256, expires_at
                        FROM career_radar_private.job_description
                        WHERE job_id = %s
                        ORDER BY collected_at DESC, description_id DESC
                        LIMIT 1
                    ) AS latest
                    WHERE latest.description_sha256 = %s AND latest.expires_at > %s
                )
                ON CONFLICT (job_id, description_sha256, collected_at) DO NOTHING
            """, (job_id, description, collected_at, expires_at, digest,
                  job_id, digest, refresh_by))

        cursor.executemany("""
            INSERT INTO career_radar_private.job_skill
                (job_id, skill_id, skill_name, category, extraction_version)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (job_id, skill_id, extraction_version) DO NOTHING
        """, [(job_ids[skill['canonical_url']], skill['skill_id'], skill['skill_name'],
               skill['category'], skill['extraction_version']) for skill in evidence])
