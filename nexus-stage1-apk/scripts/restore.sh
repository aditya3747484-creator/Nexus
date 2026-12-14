#!/usr/bin/env bash
set -euo pipefail

# Nexus Chat - Database Restore Script
# Usage: ./scripts/restore.sh /srv/server/backups/nexus-chat/<TIMESTAMP>

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <backup_directory>" >&2
  exit 1
fi

BACKUP_DIR="$1"
PROJECT_DIR="${PROJECT_DIR:-/srv/server/projects/nexus-chat}"

if [[ ! -d "${BACKUP_DIR}" ]]; then
  echo "Error: Backup directory not found: ${BACKUP_DIR}" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "${PROJECT_DIR}/.env"
set +a

echo "[1/4] Verifying SHA-256 checksums..."
(cd "${BACKUP_DIR}" && sha256sum -c SHA256SUMS)

DB_DUMP="$(find "${BACKUP_DIR}" -maxdepth 1 -name '*.dump' | head -n 1)"
if [[ -z "${DB_DUMP}" ]]; then
  echo "Error: No .dump file found in ${BACKUP_DIR}" >&2
  exit 1
fi

echo "[2/4] Verifying dump readability..."
podman exec -i nexus-postgres pg_restore --list < "${DB_DUMP}" > /dev/null

echo "[3/4] Stopping backend container during restore..."
podman stop nexus-backend || true

echo "[4/4] Restoring database..."
podman exec -i nexus-postgres pg_restore \
  -U "${POSTGRES_USER:-nexus_app}" \
  -d "${POSTGRES_DB:-nexus_chat}" \
  --clean --if-exists < "${DB_DUMP}"

podman start nexus-backend
echo "Restore complete."
