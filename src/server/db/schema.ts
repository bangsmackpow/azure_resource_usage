import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

// =========================================================
// Better Auth Core Tables
// =========================================================

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' })
    .notNull()
    .default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [index('idx_session_user_id').on(table.userId)]
)

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', {
      mode: 'timestamp_ms',
    }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', {
      mode: 'timestamp_ms',
    }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('idx_account_user_id').on(table.userId)]
)

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('idx_verification_identifier').on(table.identifier)]
)

// =========================================================
// PocketCloud User Settings (Strictly Private Per User)
// =========================================================

export const userSettings = sqliteTable('user_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  customerName: text('customer_name').notNull().default(''),
  preparedBy: text('prepared_by').notNull().default(''),
  currencyCode: text('currency_code').notNull().default('USD'),
  hoursPerMonth: real('hours_per_month').notNull().default(730),
  logoDataUrl: text('logo_data_url'),
  azureTenantId: text('azure_tenant_id'),
  azureClientId: text('azure_client_id'),
  azureClientSecretEnc: text('azure_client_secret_enc'),
  azureSubscriptionIds: text('azure_subscription_ids').notNull().default('[]'),
  updatedAt: text('updated_at').notNull(),
})

// =========================================================
// Teams, Membership & Email Invitations
// =========================================================

export const teams = sqliteTable('teams', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdByUserId: text('created_by_user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  brandCustomerName: text('brand_customer_name'),
  brandPreparedBy: text('brand_prepared_by'),
  brandLogoDataUrl: text('brand_logo_data_url'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const teamMembers = sqliteTable(
  'team_members',
  {
    id: text('id').primaryKey(),
    teamId: text('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    joinedAt: text('joined_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_team_members_team_user').on(table.teamId, table.userId),
    index('idx_team_members_user').on(table.userId),
  ]
)

export const teamInvitations = sqliteTable(
  'team_invitations',
  {
    id: text('id').primaryKey(),
    teamId: text('team_id')
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role').notNull().default('member'),
    invitedByUserId: text('invited_by_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    status: text('status').notNull().default('pending'),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_team_invitations_team_status').on(table.teamId, table.status),
    index('idx_team_invitations_email_status').on(table.email, table.status),
  ]
)

// =========================================================
// Cloud Inventory Snapshots & Resources
// =========================================================

export const snapshots = sqliteTable(
  'snapshots',
  {
    id: text('id').primaryKey(),
    ownerUserId: text('owner_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    teamId: text('team_id').references(() => teams.id, {
      onDelete: 'set null',
    }),
    cloudProvider: text('cloud_provider').notNull().default('azure'),
    name: text('name').notNull(),
    source: text('source').notNull(),
    currencyCode: text('currency_code').notNull().default('USD'),
    hoursPerMonth: real('hours_per_month').notNull().default(730),
    subscriptionCount: integer('subscription_count').notNull().default(0),
    resourceCount: integer('resource_count').notNull().default(0),
    pricedCount: integer('priced_count').notNull().default(0),
    estimatedCount: integer('estimated_count').notNull().default(0),
    unmappedCount: integer('unmapped_count').notNull().default(0),
    freeCount: integer('free_count').notNull().default(0),
    totalMonthlyPayg: real('total_monthly_payg').notNull().default(0),
    totalMonthlyRi1y: real('total_monthly_ri1y').notNull().default(0),
    totalMonthlyRi3y: real('total_monthly_ri3y').notNull().default(0),
    notes: text('notes'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_snapshots_owner_created').on(
      table.ownerUserId,
      table.createdAt
    ),
    index('idx_snapshots_team_created').on(table.teamId, table.createdAt),
  ]
)

export const snapshotResources = sqliteTable(
  'snapshot_resources',
  {
    id: text('id').primaryKey(),
    snapshotId: text('snapshot_id')
      .notNull()
      .references(() => snapshots.id, { onDelete: 'cascade' }),
    armId: text('arm_id').notNull(),
    subscriptionId: text('subscription_id').notNull(),
    subscriptionName: text('subscription_name'),
    resourceGroup: text('resource_group').notNull(),
    name: text('name').notNull(),
    resourceType: text('resource_type').notNull(),
    serviceCategory: text('service_category').notNull(),
    location: text('location').notNull(),
    skuName: text('sku_name'),
    skuTier: text('sku_tier'),
    kind: text('kind'),
    powerState: text('power_state'),
    tagsJson: text('tags_json').notNull().default('{}'),
    propertiesJson: text('properties_json').notNull().default('{}'),
    pricingStatus: text('pricing_status').notNull().default('pending'),
    pricingBasis: text('pricing_basis'),
    meterName: text('meter_name'),
    productName: text('product_name'),
    unitOfMeasure: text('unit_of_measure'),
    quantity: real('quantity').notNull().default(1),
    unitPricePayg: real('unit_price_payg').notNull().default(0),
    monthlyPayg: real('monthly_payg').notNull().default(0),
    monthlyRi1y: real('monthly_ri1y').notNull().default(0),
    monthlyRi3y: real('monthly_ri3y').notNull().default(0),
    ri1yEligible: integer('ri1y_eligible').notNull().default(0),
    ri3yEligible: integer('ri3y_eligible').notNull().default(0),
    ri1yType: text('ri1y_type'),
    ri3yType: text('ri3y_type'),
    monitorMetricName: text('monitor_metric_name'),
    monitorMetricValue: real('monitor_metric_value'),
    monitorMetricUnit: text('monitor_metric_unit'),
    isOverridden: integer('is_overridden').notNull().default(0),
    overrideMonthlyPayg: real('override_monthly_payg'),
    overrideQuantity: real('override_quantity'),
    overrideNotes: text('override_notes'),
    overrideUpdatedByName: text('override_updated_by_name'),
    rawRetailItemsJson: text('raw_retail_items_json'),
  },
  (table) => [
    index('idx_snapshot_resources_snapshot').on(table.snapshotId),
    index('idx_snapshot_resources_status').on(
      table.snapshotId,
      table.pricingStatus
    ),
  ]
)

// =========================================================
// Shared Public Retail Price Cache
// =========================================================

export const priceCache = sqliteTable(
  'price_cache',
  {
    cacheKey: text('cache_key').primaryKey(),
    currencyCode: text('currency_code').notNull(),
    itemsJson: text('items_json').notNull(),
    fetchedAt: text('fetched_at').notNull(),
  },
  (table) => [index('idx_price_cache_fetched').on(table.fetchedAt)]
)
