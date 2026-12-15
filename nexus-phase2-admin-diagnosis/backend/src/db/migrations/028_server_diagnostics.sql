CREATE TABLE IF NOT EXISTS server_error_logs (
  id BIGSERIAL PRIMARY KEY,
  level TEXT NOT NULL DEFAULT 'error',
  source TEXT NOT NULL DEFAULT 'express',
  method TEXT,
  route TEXT,
  status_code INT,
  message TEXT NOT NULL,
  stack TEXT,
  duration_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_server_error_logs_created_at
  ON server_error_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS server_health_reports (
  id BIGSERIAL PRIMARY KEY,
  period_days INT NOT NULL DEFAULT 7,
  health_score INT NOT NULL DEFAULT 100,
  status TEXT NOT NULL DEFAULT 'healthy',
  summary_json JSONB NOT NULL,
  report_markdown TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_server_health_reports_created_at
  ON server_health_reports (created_at DESC);
