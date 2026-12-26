# Nexus Security v1.0 — Manual Infrastructure Checklist

Everything below is outside code and takes ~10 minutes to finish once.

## 1. Separate Sync Secret (Fedora + Render)
Generate a random 32-byte secret on Fedora:
```bash
openssl rand -hex 32
```
Add it as `FEDORA_SYNC_SECRET=<paste-value>` in:
- `/srv/server/projects/nexus-chat/.env` on Fedora
- Render Dashboard -> your secondary service -> **Environment**

Then restart backend (`podman compose up -d backend`). The **Sync Secret** badge in **Security & Sessions** turns green.

## 2. Automated Daily Backups (Fedora)
Run a manual backup + read-only verification test first:
```bash
chmod +x scripts/backup.sh scripts/verify-latest-backup.sh
./scripts/backup.sh
./scripts/verify-latest-backup.sh
```
To run automatically every day at 3:00 AM (`crontab -e`):
```cron
0 3 * * * /srv/server/projects/nexus-chat/scripts/backup.sh >> /srv/server/backups/nexus-chat/backup.log 2>&1
```

## 3. Fedora Firewall & SSH
```bash
sudo firewall-cmd --list-all
sudo grep -E '^(PermitRootLogin|PasswordAuthentication)' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/* 2>/dev/null
```
Goal: keep only needed ports open (since Cloudflare Tunnel + Tailscale handle web traffic), disable root SSH login, and use SSH keys instead of passwords.

## 4. Note on `compose.yaml` `user: "0:0"`
Your backend already runs as `USER node` in its Containerfile, has `read_only: true`, `tmpfs: /tmp`, and `no-new-privileges:true`.
`user: "0:0"` in `compose.yaml` is only kept so rootless Podman maps the container user to your Fedora user `aditya` for `/run/media/aditya` media access. Keep it as-is unless you change the media mount permissions.

## 5. Render Secondary Server
- Enable **2FA** on your Render account.
- Keep `NODE_ENV=production` and `DB_SSL_MODE=require` (Neon TLS is now strictly verified by `pool.js`).
- Keep `SESSION_SECRET` and `FEDORA_SYNC_SECRET` matching Fedora.

## 6. Cloudflare
- **SSL/TLS mode:** Full (strict).
- **WAF / Rate Limiting:** Add a simple rule on `/api/auth/login` (e.g., 10 requests / minute per IP).
- **Always Use HTTPS:** ON.
