#!/usr/bin/env bash
set -euo pipefail

# Nexus Chat - Read-Only Latest Backup Verifier (does NOT touch live DB)
BACKUP_ROOT="${BACKUP_ROOT:-/srv/server/backups/nexus-chat}"

if [[ ! -d "${BACKUP_ROOT}" ]]; then
  echo "No backup root found at ${BACKUP_ROOT}" >&2
  exit 1
fi

LATEST_DIR="$(find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d | sort | tail -n 1)"
if [[ -z "${LATEST_DIR}" ]]; then
  echo "No backups found inside ${BACKUP_ROOT}" >&2
  exit 1
fi

echo "Checking latest backup: ${LATEST_DIR}"
(cd "${LATEST_DIR}" && sha256sum -c SHA256SUMS)

DB_DUMP="$(find "${LATEST_DIR}" -maxdepth 1 -name '*.dump' | head -n 1)"
if [[ -z "${DB_DUMP}" ]]; then
  echo "Error: No .dump file found in ${LATEST_DIR}" >&2
  exit 1
fi

podman exec -i nexus-postgres pg_restore --list < "${DB_DUMP}" > /dev/null
echo "OK: SHA-256 checksums and pg_restore table-of-contents verified."
