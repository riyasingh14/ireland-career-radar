"""Open a certificate-verified PostgreSQL connection using runner credentials."""

import os
import tempfile
from contextlib import contextmanager


class DatabaseFailure(RuntimeError):
    """A database failure safe to report in workflow logs."""


@contextmanager
def connect():
    import psycopg

    dsn = os.environ.get("CAREER_RADAR_DATABASE_URL")
    if not dsn:
        raise DatabaseFailure("Database connection secret is missing.")
    ca = os.environ.get("CAREER_RADAR_DATABASE_CA")
    if not ca:
        raise DatabaseFailure("Database CA certificate secret is missing.")
    try:
        parameters = psycopg.conninfo.conninfo_to_dict(dsn)
    except psycopg.ProgrammingError:
        raise DatabaseFailure("Database connection secret is not a valid PostgreSQL connection string.") from None
    hostname = parameters.get("host", "")
    if not hostname or "," in hostname or hostname.startswith(("/", "@")):
        raise DatabaseFailure("Database connection secret must specify a single TCP hostname.")
    connected = False
    try:
        # Use the provider's CA and override any less secure DSN settings.
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8") as certificate:
            certificate.write(ca)
            certificate.flush()
            with psycopg.connect(
                dsn,
                host=hostname,
                connect_timeout=10,
                sslmode="verify-full",
                sslrootcert=certificate.name,
                gssencmode="disable",
            ) as connection:
                connected = True
                yield connection
    except psycopg.OperationalError as error:
        if connected:
            raise DatabaseFailure("Database connection was interrupted during private ingestion. Verify the run before retrying.") from None
        # Report only fixed messages. Driver errors may contain connection details.
        detail = str(error).lower()
        if "password authentication failed" in detail or "tenant or user not found" in detail:
            message = "Supabase rejected the database login. Check the pooler username and password."
        elif "certificate" in detail or "ssl" in detail or "tls" in detail:
            message = "Database TLS verification failed. Check the Supabase hostname and CA certificate."
        else:
            message = "Could not reach or log in to the database. Check the Supabase pooler connection string."
        raise DatabaseFailure(message) from None
    except (OSError, psycopg.Error):
        raise DatabaseFailure("Private database write failed. The transaction was rolled back.") from None
