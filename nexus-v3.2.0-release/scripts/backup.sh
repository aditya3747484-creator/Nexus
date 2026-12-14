#!/usr/bin/env bash
set -euo pipefail

# Nexus Chat - Automated PostgreSQL & Configuration Backup Script
# Stores backups outside the live database volume and verifies integrity.

PROJECT_DIR="${PROJECT_DIR:-/srv/server/projects/nexus-chat}"
BACKUP_ROOT="${BACKUP_ROOT:-/srv/server/backups/nexus-chat}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_DIR="${BACKUP_ROOT}/${TIMESTAMP}"

if [[ ! -f "${PROJECT_DIR}/.env" ]]; then
  echo "Error: ${PROJECT_DIR}/.env not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source "${PROJECT_DIR}/.env"
set +a

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_ROOT}" "${BACKUP_DIR}"

DB_DUMP="${BACKUP_DIR}/nexus_chat_${TIMESTAMP}.dump"
CONF_TAR="${BACKUP_DIR}/nexus_config_${TIMESTAMP}.tar.gz"

echo "[1/4] Dumping PostgreSQL database..."
podman exec nexus-postgres pg_dump \
  -U "${POSTGRES_USER:-nexus_app}" \
  -d "${POSTGRES_DB:-nexus_chat}" \
  -Fc > "${DB_DUMP}"

echo "[2/4] Verifying database dump integrity..."
podman exec -i nexus-postgres pg_restore --list < "${DB_DUMP}" > /dev/null

echo "[3/4] Backing up configuration files..."
tar -czf "${CONF_TAR}" \
  -C "${PROJECT_DIR}" \
  .env \
  compose.yaml \
  caddy/Caddyfile
chmod 600 "${DB_DUMP}" "${CONF_TAR}"

echo "[4/4] Generating SHA-256 checksums..."
(cd "${BACKUP_DIR}" && sha256sum "$(basename "${DB_DUMP}")" "$(basename "${CONF_TAR}")" > SHA256SUMS)
chmod 600 "${BACKUP_DIR}/SHA256SUMS"

# Prune backups older than RETENTION_DAYS
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime +"${RETENTION_DAYS}" -exec rm -rf {} +

echo "Backup completed and verified: ${BACKUP_DIR}"
