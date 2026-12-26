"""Perform a read-only, certificate-verified connection check without logging a DSN."""

import os
import sys
import tempfile

import psycopg


def main() -> int:
    dsn = os.environ.get("CAREER_RADAR_DATABASE_URL")
    if not dsn:
        print("Database connection secret is missing.", file=sys.stderr)
        return 1
    ca = os.environ.get("CAREER_RADAR_DATABASE_CA")
    if not ca:
        print("Database CA certificate secret is missing.", file=sys.stderr)
        return 1
    try:
        parameters = psycopg.conninfo.conninfo_to_dict(dsn)
    except psycopg.ProgrammingError:
        print("Database connection secret is not a valid PostgreSQL connection string.", file=sys.stderr)
        return 1
    hostname = parameters.get("host", "")
    if not hostname or "," in hostname or hostname.startswith(("/", "@")):
        print("Database connection secret must specify a single TCP hostname.", file=sys.stderr)
        return 1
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
                with connection.cursor() as cursor:
                    cursor.execute("SELECT 1")
                    if cursor.fetchone() != (1,):
                        raise ValueError("Unexpected result")
    except psycopg.OperationalError as error:
        # Report only fixed messages. Driver errors may contain connection details.
        detail = str(error).lower()
        if "password authentication failed" in detail or "tenant or user not found" in detail:
            message = "Supabase rejected the database login. Check the pooler username and password."
        elif "certificate" in detail or "ssl" in detail or "tls" in detail:
            message = "Database TLS verification failed. Check the Supabase hostname and CA certificate."
        else:
            message = "Could not reach or log in to the database. Check the Supabase pooler connection string."
        print(message, file=sys.stderr)
        return 1
    except (OSError, ValueError, psycopg.Error):
        print("Could not complete the database connection check.", file=sys.stderr)
        return 1
    print("Database connection verified with TLS and a read-only query.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
