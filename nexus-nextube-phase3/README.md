# Nexus Chat

A private, self-hosted, two-person real-time messaging platform inspired by Instagram Direct Messages, built for deployment on Fedora Linux with rootless Podman.

## Features

- **Strictly Private (2 Users + Separate Admin)**: No public registration; accounts are provisioned by the administrator.
- **Real-Time Messaging**: Instant delivery, cursor-paginated history, replies, editing, soft-deletion, and emoji support via Socket.IO + PostgreSQL.
- **Live Presence**: Multi-session online/offline status, 5-second disconnect grace period, heartbeats, last-seen timestamps, typing indicators, and read receipts (all governed by per-user privacy consent toggles).
- **Security & Session Transparency**: Argon2id password hashing, PostgreSQL-backed HTTP-only/SameSite sessions, CSRF protection, login rate limiting, device/OS/browser session tracking, individual/bulk session revocation, and consent-based shared login alerts.
- **Account & Admin Dashboards**: Profile & avatar management, light/dark/system themes, one-time recovery codes, system/database health monitoring, and security audit logs.

---

## 1. Local Development (Without Containers)

1. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `SESSION_SECRET`.
2. Start a local PostgreSQL 16+ database, then run migrations and seed accounts:
   ```bash
   cd backend
   npm install
   npm run migrate
   npm run seed:accounts
   npm run dev
   ```
3. In a second terminal, start the frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Open `http://localhost:5173`.

---

## 2. Fedora Linux Deployment (Rootless Podman)

1. Place the project at `/srv/server/projects/nexus-chat/`.
2. Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   chmod 600 .env
   ```
   Set strong values for:
   - `POSTGRES_PASSWORD`
   - `SESSION_SECRET` (`openssl rand -hex 64`)
   - `APP_ORIGIN=https://chat.yourdomain.com`
   - `CLOUDFLARE_TUNNEL_TOKEN=<your_tunnel_token>`
3. Build and start the core stack (or include `--profile tunnel` when Cloudflare Tunnel is configured):
   ```bash
   podman compose --profile tunnel up -d --build
   ```
4. Seed the separate admin account and the two messaging accounts:
   ```bash
   podman compose exec backend npm run seed:accounts
   ```
5. Verify local health:
   ```bash
   curl -s http://127.0.0.1:8080/api/health
   ```

---

## 3. Public Internet Access (Cloudflare Tunnel)

1. In Cloudflare Zero Trust Dashboard, create a Tunnel and copy the tunnel token into `.env` (`CLOUDFLARE_TUNNEL_TOKEN`).
2. Add a Public Hostname route in the tunnel pointing `chat.yourdomain.com` to:
   - **Type**: `HTTP`
   - **URL**: `caddy:8080`
3. Start the stack with `--profile tunnel`:
   ```bash
   podman compose --profile tunnel up -d
   ```
4. No host firewall ports need to be opened, Tailscale is not required for messaging access, and existing Nextcloud/Jellyfin containers remain isolated.

---

## 4. Backups & Recovery

Backups are stored in `/srv/server/backups/nexus-chat/` (outside the live `nexus_pgdata` volume) and verified automatically using `pg_restore --list` and `sha256sum`.

1. Make scripts executable:
   ```bash
   chmod +x scripts/backup.sh scripts/restore.sh
   ```
2. Run a manual backup:
   ```bash
   ./scripts/backup.sh
   ```
3. Enable daily automated backups via rootless systemd user timer:
   ```bash
   mkdir -p ~/.config/systemd/user
   cp deploy/systemd/nexus-chat-backup.* ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user enable --now nexus-chat-backup.timer
   ```
4. Restore from a backup:
   ```bash
   ./scripts/restore.sh /srv/server/backups/nexus-chat/<TIMESTAMP>
   ```

---

## 5. Security Review & Privacy Limitations

- **Server-Readable Storage**: Messages are stored as text in PostgreSQL, protected in transit by TLS/HTTPS and on the server by disk/volume isolation. Client-side end-to-end encryption (E2EE) is planned as a future milestone.
- **Password Recovery**: Uses administrator-issued, 15-minute single-use recovery codes stored as SHA-256 hashes (no SMTP server required).
- **Container Isolation**: `backend` and `frontend` run as non-root users with `read_only: true` and `no-new-privileges:true` on an isolated `nexus_internal` network. PostgreSQL is never exposed to the host or internet.
