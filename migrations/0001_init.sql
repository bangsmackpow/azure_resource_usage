-- Initial D1 schema for Azure Usage & List-Price Reporting Tool

CREATE TABLE IF NOT EXISTS settings (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL DEFAULT 'Customer Organization',
  prepared_by TEXT NOT NULL DEFAULT 'Cloud Advisory Practice',
  currency_code TEXT NOT NULL DEFAULT 'USD',
  hours_per_month REAL NOT NULL DEFAULT 730,
  logo_data_url TEXT,
  azure_tenant_id TEXT,
  azure_client_id TEXT,
  azure_client_secret_enc TEXT,
  azure_subscription_ids TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshots (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'USD',
  hours_per_month REAL NOT NULL DEFAULT 730,
  subscription_count INTEGER NOT NULL DEFAULT 0,
  resource_count INTEGER NOT NULL DEFAULT 0,
  priced_count INTEGER NOT NULL DEFAULT 0,
  estimated_count INTEGER NOT NULL DEFAULT 0,
  unmapped_count INTEGER NOT NULL DEFAULT 0,
  free_count INTEGER NOT NULL DEFAULT 0,
  total_monthly_payg REAL NOT NULL DEFAULT 0,
  total_monthly_ri1y REAL NOT NULL DEFAULT 0,
  total_monthly_ri3y REAL NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS snapshot_resources (
  id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
  arm_id TEXT NOT NULL,
  subscription_id TEXT NOT NULL,
  subscription_name TEXT,
  resource_group TEXT NOT NULL,
  name TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  service_category TEXT NOT NULL,
  location TEXT NOT NULL,
  sku_name TEXT,
  sku_tier TEXT,
  kind TEXT,
  power_state TEXT,
  tags_json TEXT NOT NULL DEFAULT '{}',
  properties_json TEXT NOT NULL DEFAULT '{}',
  pricing_status TEXT NOT NULL DEFAULT 'pending',
  pricing_basis TEXT,
  meter_name TEXT,
  product_name TEXT,
  unit_of_measure TEXT,
  quantity REAL NOT NULL DEFAULT 1,
  unit_price_payg REAL NOT NULL DEFAULT 0,
  monthly_payg REAL NOT NULL DEFAULT 0,
  monthly_ri1y REAL NOT NULL DEFAULT 0,
  monthly_ri3y REAL NOT NULL DEFAULT 0,
  ri1y_eligible INTEGER NOT NULL DEFAULT 0,
  ri3y_eligible INTEGER NOT NULL DEFAULT 0,
  ri1y_type TEXT,
  ri3y_type TEXT,
  monitor_metric_name TEXT,
  monitor_metric_value REAL,
  monitor_metric_unit TEXT,
  is_overridden INTEGER NOT NULL DEFAULT 0,
  override_monthly_payg REAL,
  override_quantity REAL,
  override_notes TEXT,
  raw_retail_items_json TEXT
);

CREATE TABLE IF NOT EXISTS price_cache (
  cache_key TEXT PRIMARY KEY,
  currency_code TEXT NOT NULL,
  items_json TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snapshot_resources_snapshot
  ON snapshot_resources(snapshot_id);

CREATE INDEX IF NOT EXISTS idx_snapshot_resources_status
  ON snapshot_resources(snapshot_id, pricing_status);

CREATE INDEX IF NOT EXISTS idx_price_cache_fetched
  ON price_cache(fetched_at);
