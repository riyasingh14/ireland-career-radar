"""Perform a read-only, certificate-verified connection check without logging a DSN."""

import os
import sys

import psycopg


def main() -> int:
    dsn = os.environ.get("CAREER_RADAR_DATABASE_URL")
    if not dsn:
        print("Database connection secret is missing.", file=sys.stderr)
        return 1
    try:
        # Explicit options override the DSN and ensure both certificate and hostname
        # are verified against the runner's trusted public CA bundle.
        with psycopg.connect(
            dsn,
            connect_timeout=10,
            sslmode="verify-full",
            sslrootcert="/etc/ssl/certs/ca-certificates.crt",
            gssencmode="disable",
        ) as connection:
            if not connection.info.ssl_in_use:
                raise ValueError("TLS is required")
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                if cursor.fetchone() != (1,):
                    raise ValueError("Unexpected result")
    except Exception:
        # Connection errors can contain credentials or server details.
        print("Database connection check failed; verify the secret, network access and trusted CA.", file=sys.stderr)
        return 1
    print("Database connection verified with TLS and a read-only query.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
