import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm'
import type {
  AppSettings,
  CloudProvider,
  CommitmentType,
  NormalizedAzureResource,
  PricingStatus,
  RetailPriceItem,
  ServiceCategory,
  SnapshotResource,
  SnapshotSource,
  SnapshotSummary,
  TeamBranding,
  TeamInvitationInfo,
  TeamInvitationStatus,
  TeamInviteRole,
  TeamMemberInfo,
  TeamRole,
  TeamSummary,
} from '@/lib/types'
import {
  canDeleteTeam,
  canManageSnapshot,
  canManageTeam,
  canViewOrEditSnapshot,
} from '@/server/authz'
import type { AppDb } from '@/server/db/client'
import {
  priceCache,
  snapshotResources,
  snapshots,
  teamInvitations,
  teamMembers,
  teams,
  user,
  userSettings,
} from '@/server/db/schema'

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function slugifyTeamName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return base || 'team'
}

function mapResourceRow(
  row: typeof snapshotResources.$inferSelect
): SnapshotResource {
  return {
    id: row.id,
    snapshotId: row.snapshotId,
    armId: row.armId,
    subscriptionId: row.subscriptionId,
    subscriptionName: row.subscriptionName,
    resourceGroup: row.resourceGroup,
    name: row.name,
    resourceType: row.resourceType,
    serviceCategory: row.serviceCategory as ServiceCategory,
    location: row.location,
    skuName: row.skuName,
    skuTier: row.skuTier,
    kind: row.kind,
    powerState: row.powerState,
    tags: safeJsonParse<Record<string, string>>(row.tagsJson, {}),
    properties: safeJsonParse(row.propertiesJson, {}),
    pricingStatus: row.pricingStatus as PricingStatus,
    pricingBasis: row.pricingBasis,
    meterName: row.meterName,
    productName: row.productName,
    unitOfMeasure: row.unitOfMeasure,
    quantity: row.quantity,
    unitPricePayg: row.unitPricePayg,
    monthlyPayg: row.monthlyPayg,
    monthlyRi1y: row.monthlyRi1y,
    monthlyRi3y: row.monthlyRi3y,
    ri1yEligible: row.ri1yEligible === 1,
    ri3yEligible: row.ri3yEligible === 1,
    ri1yType: (row.ri1yType as CommitmentType) ?? null,
    ri3yType: (row.ri3yType as CommitmentType) ?? null,
    monitorMetricName: row.monitorMetricName,
    monitorMetricValue: row.monitorMetricValue,
    monitorMetricUnit: row.monitorMetricUnit,
    isOverridden: row.isOverridden === 1,
    overrideMonthlyPayg: row.overrideMonthlyPayg,
    overrideQuantity: row.overrideQuantity,
    overrideNotes: row.overrideNotes,
    overrideUpdatedByName: row.overrideUpdatedByName,
    rawRetailItems: safeJsonParse<RetailPriceItem[]>(
      row.rawRetailItemsJson,
      []
    ),
  }
}

function mapSnapshotSummary(
  row: typeof snapshots.$inferSelect,
  opts: {
    viewerUserId: string
    ownerName: string
    teamName: string | null
  }
): SnapshotSummary {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    ownerName: opts.ownerName,
    teamId: row.teamId,
    teamName: opts.teamName,
    isOwner: row.ownerUserId === opts.viewerUserId,
    cloudProvider: (row.cloudProvider as CloudProvider) || 'azure',
    name: row.name,
    source: row.source as SnapshotSource,
    currencyCode: row.currencyCode,
    hoursPerMonth: row.hoursPerMonth,
    subscriptionCount: row.subscriptionCount,
    resourceCount: row.resourceCount,
    pricedCount: row.pricedCount,
    estimatedCount: row.estimatedCount,
    unmappedCount: row.unmappedCount,
    freeCount: row.freeCount,
    totalMonthlyPayg: row.totalMonthlyPayg,
    totalMonthlyRi1y: row.totalMonthlyRi1y,
    totalMonthlyRi3y: row.totalMonthlyRi3y,
    notes: row.notes,
    createdAt: row.createdAt,
  }
}

// =========================================================
// User Settings & Private Credentials
// =========================================================

export async function getRawUserSettings(
  db: AppDb,
  userId: string
): Promise<typeof userSettings.$inferSelect | null> {
  const row = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .get()
  return row ?? null
}

export async function getUserSettings(
  db: AppDb,
  userId: string
): Promise<AppSettings> {
  const row = await getRawUserSettings(db, userId)
  if (!row) {
    return {
      userId,
      customerName: '',
      preparedBy: '',
      currencyCode: 'USD',
      hoursPerMonth: 730,
      logoDataUrl: null,
      azureTenantId: null,
      azureClientId: null,
      hasClientSecret: false,
      azureSubscriptionIds: [],
      updatedAt: new Date().toISOString(),
    }
  }
  return {
    userId: row.userId,
    customerName: row.customerName,
    preparedBy: row.preparedBy,
    currencyCode: row.currencyCode,
    hoursPerMonth: row.hoursPerMonth,
    logoDataUrl: row.logoDataUrl,
    azureTenantId: row.azureTenantId,
    azureClientId: row.azureClientId,
    hasClientSecret: Boolean(row.azureClientSecretEnc),
    azureSubscriptionIds: safeJsonParse<string[]>(row.azureSubscriptionIds, []),
    updatedAt: row.updatedAt,
  }
}

export async function upsertUserSettings(
  db: AppDb,
  userId: string,
  patch: {
    customerName?: string
    preparedBy?: string
    currencyCode?: string
    hoursPerMonth?: number
    logoDataUrl?: string | null
    azureTenantId?: string | null
    azureClientId?: string | null
    azureClientSecretEnc?: string | null
    clearClientSecret?: boolean
    azureSubscriptionIds?: string[]
  }
): Promise<AppSettings> {
  const existing = await getRawUserSettings(db, userId)
  const now = new Date().toISOString()

  const customerName = patch.customerName ?? existing?.customerName ?? ''
  const preparedBy = patch.preparedBy ?? existing?.preparedBy ?? ''
  const currencyCode = patch.currencyCode ?? existing?.currencyCode ?? 'USD'
  const hoursPerMonth = patch.hoursPerMonth ?? existing?.hoursPerMonth ?? 730
  const logoDataUrl =
    patch.logoDataUrl !== undefined
      ? patch.logoDataUrl
      : (existing?.logoDataUrl ?? null)
  const azureTenantId =
    patch.azureTenantId !== undefined
      ? patch.azureTenantId
      : (existing?.azureTenantId ?? null)
  const azureClientId =
    patch.azureClientId !== undefined
      ? patch.azureClientId
      : (existing?.azureClientId ?? null)

  let azureClientSecretEnc = existing?.azureClientSecretEnc ?? null
  if (patch.clearClientSecret) {
    azureClientSecretEnc = null
  } else if (patch.azureClientSecretEnc !== undefined) {
    azureClientSecretEnc = patch.azureClientSecretEnc
  }

  const azureSubscriptionIds =
    patch.azureSubscriptionIds !== undefined
      ? JSON.stringify(patch.azureSubscriptionIds)
      : (existing?.azureSubscriptionIds ?? '[]')

  await db
    .insert(userSettings)
    .values({
      userId,
      customerName,
      preparedBy,
      currencyCode,
      hoursPerMonth,
      logoDataUrl,
      azureTenantId,
      azureClientId,
      azureClientSecretEnc,
      azureSubscriptionIds,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: {
        customerName,
        preparedBy,
        currencyCode,
        hoursPerMonth,
        logoDataUrl,
        azureTenantId,
        azureClientId,
        azureClientSecretEnc,
        azureSubscriptionIds,
        updatedAt: now,
      },
    })

  return getUserSettings(db, userId)
}

// =========================================================
// Teams, Membership & Invitations
// =========================================================

export async function getUserTeamIds(
  db: AppDb,
  userId: string
): Promise<string[]> {
  const rows = await db
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.userId, userId))
    .all()
  return rows.map((r) => r.teamId)
}

export async function getTeamMembership(
  db: AppDb,
  teamId: string,
  userId: string
): Promise<typeof teamMembers.$inferSelect | null> {
  const row = await db
    .select()
    .from(teamMembers)
    .where(
      and(eq(teamMembers.teamId, teamId), eq(teamMembers.userId, userId))
    )
    .get()
  return row ?? null
}

export async function getTeamBranding(
  db: AppDb,
  teamId: string
): Promise<TeamBranding | null> {
  const row = await db
    .select()
    .from(teams)
    .where(eq(teams.id, teamId))
    .get()
  if (!row) return null
  return {
    teamId: row.id,
    teamName: row.name,
    customerName: row.brandCustomerName,
    preparedBy: row.brandPreparedBy,
    logoDataUrl: row.brandLogoDataUrl,
  }
}

export async function listUserTeams(
  db: AppDb,
  userId: string
): Promise<TeamSummary[]> {
  const myMemberships = await db
    .select()
    .from(teamMembers)
    .where(eq(teamMembers.userId, userId))
    .all()

  if (myMemberships.length === 0) return []

  const myRoleByTeam = new Map<string, TeamRole>()
  for (const m of myMemberships) {
    myRoleByTeam.set(m.teamId, m.role as TeamRole)
  }

  const teamIds = myMemberships.map((m) => m.teamId)
  const teamRows = await db
    .select()
    .from(teams)
    .where(inArray(teams.id, teamIds))
    .orderBy(asc(teams.name))
    .all()

  const memberRows = await db
    .select({
      id: teamMembers.id,
      teamId: teamMembers.teamId,
      userId: teamMembers.userId,
      role: teamMembers.role,
      joinedAt: teamMembers.joinedAt,
      name: user.name,
      email: user.email,
      image: user.image,
    })
    .from(teamMembers)
    .innerJoin(user, eq(teamMembers.userId, user.id))
    .where(inArray(teamMembers.teamId, teamIds))
    .orderBy(asc(teamMembers.joinedAt))
    .all()

  const inviteRows = await db
    .select({
      id: teamInvitations.id,
      teamId: teamInvitations.teamId,
      email: teamInvitations.email,
      role: teamInvitations.role,
      invitedByUserId: teamInvitations.invitedByUserId,
      token: teamInvitations.token,
      status: teamInvitations.status,
      expiresAt: teamInvitations.expiresAt,
      createdAt: teamInvitations.createdAt,
      invitedByName: user.name,
    })
    .from(teamInvitations)
    .innerJoin(user, eq(teamInvitations.invitedByUserId, user.id))
    .where(
      and(
        inArray(teamInvitations.teamId, teamIds),
        eq(teamInvitations.status, 'pending')
      )
    )
    .orderBy(desc(teamInvitations.createdAt))
    .all()

  const teamNameById = new Map(teamRows.map((t) => [t.id, t.name]))

  const membersByTeam = new Map<string, TeamMemberInfo[]>()
  for (const row of memberRows) {
    const list = membersByTeam.get(row.teamId) ?? []
    list.push({
      id: row.id,
      teamId: row.teamId,
      userId: row.userId,
      name: row.name,
      email: row.email,
      image: row.image,
      role: row.role as TeamRole,
      joinedAt: row.joinedAt,
    })
    membersByTeam.set(row.teamId, list)
  }

  const invitesByTeam = new Map<string, TeamInvitationInfo[]>()
  for (const row of inviteRows) {
    const list = invitesByTeam.get(row.teamId) ?? []
    list.push({
      id: row.id,
      teamId: row.teamId,
      teamName: teamNameById.get(row.teamId) ?? 'Team',
      email: row.email,
      role: row.role as TeamInviteRole,
      invitedByUserId: row.invitedByUserId,
      invitedByName: row.invitedByName,
      token: row.token,
      status: row.status as TeamInvitationStatus,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
    })
    invitesByTeam.set(row.teamId, list)
  }

  return teamRows.map((t) => {
    const role = myRoleByTeam.get(t.id) ?? 'member'
    const members = membersByTeam.get(t.id) ?? []
    const pendingInvitations = canManageTeam(role)
      ? (invitesByTeam.get(t.id) ?? [])
      : []
    return {
      id: t.id,
      name: t.name,
      slug: t.slug,
      role,
      memberCount: members.length,
      brandCustomerName: t.brandCustomerName,
      brandPreparedBy: t.brandPreparedBy,
      brandLogoDataUrl: t.brandLogoDataUrl,
      members,
      pendingInvitations,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }
  })
}

export async function createTeam(
  db: AppDb,
  userId: string,
  input: { name: string }
): Promise<TeamSummary> {
  const cleanName = input.name.trim()
  if (!cleanName) throw new Error('Team name is required')

  const now = new Date().toISOString()
  const teamId = crypto.randomUUID()
  const slug = `${slugifyTeamName(cleanName)}-${teamId.slice(0, 6)}`

  await db.batch([
    db.insert(teams).values({
      id: teamId,
      name: cleanName,
      slug,
      createdByUserId: userId,
      brandCustomerName: null,
      brandPreparedBy: null,
      brandLogoDataUrl: null,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(teamMembers).values({
      id: crypto.randomUUID(),
      teamId,
      userId,
      role: 'owner',
      joinedAt: now,
    }),
  ])

  const all = await listUserTeams(db, userId)
  const created = all.find((t) => t.id === teamId)
  if (!created) throw new Error('Failed to create team')
  return created
}

export async function updateTeam(
  db: AppDb,
  teamId: string,
  actorUserId: string,
  patch: {
    name?: string
    brandCustomerName?: string | null
    brandPreparedBy?: string | null
    brandLogoDataUrl?: string | null
  }
): Promise<TeamSummary> {
  const membership = await getTeamMembership(db, teamId, actorUserId)
  if (!membership || !canManageTeam(membership.role as TeamRole)) {
    throw new Error('FORBIDDEN: Only team owners and admins can update team settings.')
  }

  const existing = await db
    .select()
    .from(teams)
    .where(eq(teams.id, teamId))
    .get()
  if (!existing) throw new Error('Team not found')

  const now = new Date().toISOString()
  await db
    .update(teams)
    .set({
      name: patch.name?.trim() || existing.name,
      brandCustomerName:
        patch.brandCustomerName !== undefined
          ? patch.brandCustomerName?.trim() || null
          : existing.brandCustomerName,
      brandPreparedBy:
        patch.brandPreparedBy !== undefined
          ? patch.brandPreparedBy?.trim() || null
          : existing.brandPreparedBy,
      brandLogoDataUrl:
        patch.brandLogoDataUrl !== undefined
          ? patch.brandLogoDataUrl
          : existing.brandLogoDataUrl,
      updatedAt: now,
    })
    .where(eq(teams.id, teamId))

  const all = await listUserTeams(db, actorUserId)
  const updated = all.find((t) => t.id === teamId)
  if (!updated) throw new Error('Team not found')
  return updated
}

export async function deleteTeam(
  db: AppDb,
  teamId: string,
  actorUserId: string
): Promise<void> {
  const membership = await getTeamMembership(db, teamId, actorUserId)
  if (!membership || !canDeleteTeam(membership.role as TeamRole)) {
    throw new Error('FORBIDDEN: Only the team owner can delete this team.')
  }

  // Explicitly revert shared snapshots back to private before deleting team
  await db
    .update(snapshots)
    .set({ teamId: null })
    .where(eq(snapshots.teamId, teamId))

  await db.delete(teams).where(eq(teams.id, teamId))
}

export async function createTeamInvitation(
  db: AppDb,
  input: {
    teamId: string
    email: string
    role: TeamInviteRole
    invitedByUserId: string
  }
): Promise<{
  invitation: TeamInvitationInfo
  teamName: string
  inviterName: string
}> {
  const membership = await getTeamMembership(
    db,
    input.teamId,
    input.invitedByUserId
  )
  if (!membership || !canManageTeam(membership.role as TeamRole)) {
    throw new Error('FORBIDDEN: Only team owners and admins can invite members.')
  }

  const email = normalizeEmail(input.email)
  if (!email) throw new Error('Email address is required')

  const teamRow = await db
    .select()
    .from(teams)
    .where(eq(teams.id, input.teamId))
    .get()
  if (!teamRow) throw new Error('Team not found')

  const inviterRow = await db
    .select()
    .from(user)
    .where(eq(user.id, input.invitedByUserId))
    .get()
  const inviterName = inviterRow?.name || inviterRow?.email || 'A teammate'

  // Check if user with this email is already a member
  const existingUser = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, email))
    .get()

  if (existingUser) {
    const existingMember = await getTeamMembership(
      db,
      input.teamId,
      existingUser.id
    )
    if (existingMember) {
      throw new Error(`${email} is already a member of ${teamRow.name}.`)
    }
  }

  // Check for existing pending non-expired invite
  const existingInvites = await db
    .select()
    .from(teamInvitations)
    .where(
      and(
        eq(teamInvitations.teamId, input.teamId),
        eq(teamInvitations.email, email),
        eq(teamInvitations.status, 'pending')
      )
    )
    .all()

  const nowMs = Date.now()
  const activeInvite = existingInvites.find(
    (inv) => Date.parse(inv.expiresAt) > nowMs
  )
  if (activeInvite) {
    return {
      invitation: {
        id: activeInvite.id,
        teamId: activeInvite.teamId,
        teamName: teamRow.name,
        email: activeInvite.email,
        role: activeInvite.role as TeamInviteRole,
        invitedByUserId: activeInvite.invitedByUserId,
        invitedByName: inviterName,
        token: activeInvite.token,
        status: activeInvite.status as TeamInvitationStatus,
        expiresAt: activeInvite.expiresAt,
        createdAt: activeInvite.createdAt,
      },
      teamName: teamRow.name,
      inviterName,
    }
  }

  const id = crypto.randomUUID()
  const token = `${crypto.randomUUID().replace(/-/g, '')}${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
  const createdAt = new Date(nowMs).toISOString()
  const expiresAt = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString()

  await db.insert(teamInvitations).values({
    id,
    teamId: input.teamId,
    email,
    role: input.role,
    invitedByUserId: input.invitedByUserId,
    token,
    status: 'pending',
    expiresAt,
    createdAt,
  })

  return {
    invitation: {
      id,
      teamId: input.teamId,
      teamName: teamRow.name,
      email,
      role: input.role,
      invitedByUserId: input.invitedByUserId,
      invitedByName: inviterName,
      token,
      status: 'pending',
      expiresAt,
      createdAt,
    },
    teamName: teamRow.name,
    inviterName,
  }
}

export async function listPendingInvitationsForEmail(
  db: AppDb,
  email: string
): Promise<TeamInvitationInfo[]> {
  const cleanEmail = normalizeEmail(email)
  const rows = await db
    .select({
      id: teamInvitations.id,
      teamId: teamInvitations.teamId,
      teamName: teams.name,
      email: teamInvitations.email,
      role: teamInvitations.role,
      invitedByUserId: teamInvitations.invitedByUserId,
      invitedByName: user.name,
      token: teamInvitations.token,
      status: teamInvitations.status,
      expiresAt: teamInvitations.expiresAt,
      createdAt: teamInvitations.createdAt,
    })
    .from(teamInvitations)
    .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
    .innerJoin(user, eq(teamInvitations.invitedByUserId, user.id))
    .where(
      and(
        eq(teamInvitations.email, cleanEmail),
        eq(teamInvitations.status, 'pending')
      )
    )
    .orderBy(desc(teamInvitations.createdAt))
    .all()

  const nowMs = Date.now()
  return rows
    .filter((r) => Date.parse(r.expiresAt) > nowMs)
    .map((r) => ({
      id: r.id,
      teamId: r.teamId,
      teamName: r.teamName,
      email: r.email,
      role: r.role as TeamInviteRole,
      invitedByUserId: r.invitedByUserId,
      invitedByName: r.invitedByName,
      token: r.token,
      status: r.status as TeamInvitationStatus,
      expiresAt: r.expiresAt,
      createdAt: r.createdAt,
    }))
}

export async function acceptTeamInvitation(
  db: AppDb,
  input: {
    invitationId?: string
    token?: string
    userId: string
    userEmail: string
  }
): Promise<{ teamId: string }> {
  const cleanEmail = normalizeEmail(input.userEmail)
  const row = input.invitationId
    ? await db
        .select()
        .from(teamInvitations)
        .where(eq(teamInvitations.id, input.invitationId))
        .get()
    : input.token
      ? await db
          .select()
          .from(teamInvitations)
          .where(eq(teamInvitations.token, input.token))
          .get()
      : undefined

  if (!row) {
    throw new Error('Invitation not found.')
  }
  if (row.status !== 'pending') {
    throw new Error(`Invitation is already ${row.status}.`)
  }
  if (Date.parse(row.expiresAt) <= Date.now()) {
    throw new Error('This team invitation has expired.')
  }
  if (normalizeEmail(row.email) !== cleanEmail) {
    throw new Error(
      `This invitation was sent to ${row.email}. Sign in with that email address to accept it.`
    )
  }

  const now = new Date().toISOString()
  await db.batch([
    db
      .insert(teamMembers)
      .values({
        id: crypto.randomUUID(),
        teamId: row.teamId,
        userId: input.userId,
        role: row.role,
        joinedAt: now,
      })
      .onConflictDoNothing(),
    db
      .update(teamInvitations)
      .set({ status: 'accepted' })
      .where(eq(teamInvitations.id, row.id)),
  ])

  return { teamId: row.teamId }
}

export async function declineTeamInvitation(
  db: AppDb,
  input: { invitationId: string; userEmail: string }
): Promise<void> {
  const cleanEmail = normalizeEmail(input.userEmail)
  const row = await db
    .select()
    .from(teamInvitations)
    .where(eq(teamInvitations.id, input.invitationId))
    .get()
  if (!row) throw new Error('Invitation not found.')
  if (normalizeEmail(row.email) !== cleanEmail) {
    throw new Error('FORBIDDEN: This invitation does not belong to your account.')
  }
  await db
    .update(teamInvitations)
    .set({ status: 'declined' })
    .where(eq(teamInvitations.id, row.id))
}

export async function revokeTeamInvitation(
  db: AppDb,
  input: { invitationId: string; teamId: string; actorUserId: string }
): Promise<void> {
  const membership = await getTeamMembership(
    db,
    input.teamId,
    input.actorUserId
  )
  if (!membership || !canManageTeam(membership.role as TeamRole)) {
    throw new Error('FORBIDDEN: Only team owners and admins can revoke invitations.')
  }
  await db
    .update(teamInvitations)
    .set({ status: 'revoked' })
    .where(
      and(
        eq(teamInvitations.id, input.invitationId),
        eq(teamInvitations.teamId, input.teamId)
      )
    )
}

export async function removeTeamMember(
  db: AppDb,
  input: {
    teamId: string
    actorUserId: string
    targetUserId: string
  }
): Promise<void> {
  const actorMembership = await getTeamMembership(
    db,
    input.teamId,
    input.actorUserId
  )
  if (!actorMembership) {
    throw new Error('FORBIDDEN: You are not a member of this team.')
  }

  const targetMembership = await getTeamMembership(
    db,
    input.teamId,
    input.targetUserId
  )
  if (!targetMembership) {
    throw new Error('Member not found in this team.')
  }

  const isSelf = input.actorUserId === input.targetUserId
  if (!isSelf && !canManageTeam(actorMembership.role as TeamRole)) {
    throw new Error('FORBIDDEN: Only team owners and admins can remove members.')
  }

  if (targetMembership.role === 'owner') {
    const owners = await db
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .where(
        and(
          eq(teamMembers.teamId, input.teamId),
          eq(teamMembers.role, 'owner')
        )
      )
      .all()

    if (owners.length <= 1) {
      throw new Error(
        isSelf
          ? 'You are the sole owner of this team. Promote another owner or delete the team instead.'
          : 'Cannot remove the sole owner of a team.'
      )
    }
    if (!isSelf && actorMembership.role !== 'owner') {
      throw new Error('FORBIDDEN: Only an owner can remove another owner.')
    }
  }

  // Remove membership and unshare anything that user created in this team
  // so every snapshot they created remains intact in their private space.
  await db.batch([
    db
      .delete(teamMembers)
      .where(
        and(
          eq(teamMembers.teamId, input.teamId),
          eq(teamMembers.userId, input.targetUserId)
        )
      ),
    db
      .update(snapshots)
      .set({ teamId: null })
      .where(
        and(
          eq(snapshots.teamId, input.teamId),
          eq(snapshots.ownerUserId, input.targetUserId)
        )
      ),
  ])
}

export async function updateTeamMemberRole(
  db: AppDb,
  input: {
    teamId: string
    actorUserId: string
    targetUserId: string
    role: TeamRole
  }
): Promise<void> {
  const actorMembership = await getTeamMembership(
    db,
    input.teamId,
    input.actorUserId
  )
  if (!actorMembership || actorMembership.role !== 'owner') {
    throw new Error('FORBIDDEN: Only team owners can change member roles.')
  }

  const targetMembership = await getTeamMembership(
    db,
    input.teamId,
    input.targetUserId
  )
  if (!targetMembership) {
    throw new Error('Member not found.')
  }

  if (targetMembership.role === 'owner' && input.role !== 'owner') {
    const owners = await db
      .select({ id: teamMembers.id })
      .from(teamMembers)
      .where(
        and(
          eq(teamMembers.teamId, input.teamId),
          eq(teamMembers.role, 'owner')
        )
      )
      .all()
    if (owners.length <= 1) {
      throw new Error('Cannot demote the sole owner of a team.')
    }
  }

  await db
    .update(teamMembers)
    .set({ role: input.role })
    .where(
      and(
        eq(teamMembers.teamId, input.teamId),
        eq(teamMembers.userId, input.targetUserId)
      )
    )
}

// =========================================================
// Scoped Snapshots & Resources
// =========================================================

export async function listAccessibleSnapshots(
  db: AppDb,
  userId: string
): Promise<SnapshotSummary[]> {
  const teamIds = await getUserTeamIds(db, userId)
  const whereClause =
    teamIds.length > 0
      ? or(
          eq(snapshots.ownerUserId, userId),
          inArray(snapshots.teamId, teamIds)
        )
      : eq(snapshots.ownerUserId, userId)

  const rows = await db
    .select({
      snapshot: snapshots,
      ownerName: user.name,
      teamName: teams.name,
    })
    .from(snapshots)
    .innerJoin(user, eq(snapshots.ownerUserId, user.id))
    .leftJoin(teams, eq(snapshots.teamId, teams.id))
    .where(whereClause)
    .orderBy(desc(snapshots.createdAt))
    .all()

  return rows.map((r) =>
    mapSnapshotSummary(r.snapshot, {
      viewerUserId: userId,
      ownerName: r.ownerName,
      teamName: r.teamName ?? null,
    })
  )
}

export async function getAccessibleSnapshot(
  db: AppDb,
  snapshotId: string,
  userId: string
): Promise<SnapshotSummary | null> {
  const row = await db
    .select({
      snapshot: snapshots,
      ownerName: user.name,
      teamName: teams.name,
    })
    .from(snapshots)
    .innerJoin(user, eq(snapshots.ownerUserId, user.id))
    .leftJoin(teams, eq(snapshots.teamId, teams.id))
    .where(eq(snapshots.id, snapshotId))
    .get()

  if (!row) return null

  const teamIds = new Set(await getUserTeamIds(db, userId))
  if (!canViewOrEditSnapshot(row.snapshot, userId, teamIds)) {
    return null
  }

  return mapSnapshotSummary(row.snapshot, {
    viewerUserId: userId,
    ownerName: row.ownerName,
    teamName: row.teamName ?? null,
  })
}

export async function createSnapshot(
  db: AppDb,
  input: {
    id: string
    ownerUserId: string
    teamId?: string | null
    cloudProvider?: CloudProvider
    name: string
    source: SnapshotSource
    currencyCode: string
    hoursPerMonth: number
    subscriptionCount: number
    resourceCount: number
    notes?: string | null
  }
): Promise<SnapshotSummary> {
  let verifiedTeamId: string | null = null
  if (input.teamId) {
    const membership = await getTeamMembership(
      db,
      input.teamId,
      input.ownerUserId
    )
    if (!membership) {
      throw new Error('FORBIDDEN: You are not a member of the selected team.')
    }
    verifiedTeamId = input.teamId
  }

  const createdAt = new Date().toISOString()
  await db.insert(snapshots).values({
    id: input.id,
    ownerUserId: input.ownerUserId,
    teamId: verifiedTeamId,
    cloudProvider: input.cloudProvider ?? 'azure',
    name: input.name,
    source: input.source,
    currencyCode: input.currencyCode,
    hoursPerMonth: input.hoursPerMonth,
    subscriptionCount: input.subscriptionCount,
    resourceCount: input.resourceCount,
    pricedCount: 0,
    estimatedCount: 0,
    unmappedCount: 0,
    freeCount: 0,
    totalMonthlyPayg: 0,
    totalMonthlyRi1y: 0,
    totalMonthlyRi3y: 0,
    notes: input.notes ?? null,
    createdAt,
  })

  const created = await getAccessibleSnapshot(db, input.id, input.ownerUserId)
  if (!created) throw new Error('Failed to create snapshot')
  return created
}

export async function setSnapshotSharing(
  db: AppDb,
  snapshotId: string,
  ownerUserId: string,
  teamId: string | null
): Promise<SnapshotSummary> {
  const existing = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.id, snapshotId))
    .get()
  if (!existing) throw new Error('Snapshot not found')
  if (!canManageSnapshot(existing, ownerUserId)) {
    throw new Error('FORBIDDEN: Only the snapshot owner can change sharing settings.')
  }

  if (teamId !== null) {
    const membership = await getTeamMembership(db, teamId, ownerUserId)
    if (!membership) {
      throw new Error('FORBIDDEN: You must belong to a team to share with it.')
    }
  }

  await db
    .update(snapshots)
    .set({ teamId })
    .where(eq(snapshots.id, snapshotId))

  const updated = await getAccessibleSnapshot(db, snapshotId, ownerUserId)
  if (!updated) throw new Error('Snapshot not found')
  return updated
}

export async function renameSnapshot(
  db: AppDb,
  snapshotId: string,
  ownerUserId: string,
  name: string,
  notes?: string | null
): Promise<SnapshotSummary> {
  const existing = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.id, snapshotId))
    .get()
  if (!existing) throw new Error('Snapshot not found')
  if (!canManageSnapshot(existing, ownerUserId)) {
    throw new Error('FORBIDDEN: Only the snapshot owner can rename this snapshot.')
  }

  await db
    .update(snapshots)
    .set({ name, notes: notes ?? null })
    .where(eq(snapshots.id, snapshotId))

  const updated = await getAccessibleSnapshot(db, snapshotId, ownerUserId)
  if (!updated) throw new Error('Snapshot not found')
  return updated
}

export async function deleteSnapshot(
  db: AppDb,
  snapshotId: string,
  ownerUserId: string
): Promise<void> {
  const existing = await db
    .select()
    .from(snapshots)
    .where(eq(snapshots.id, snapshotId))
    .get()
  if (!existing) throw new Error('Snapshot not found')
  if (!canManageSnapshot(existing, ownerUserId)) {
    throw new Error('FORBIDDEN: Only the snapshot owner can delete this snapshot.')
  }

  await db.batch([
    db
      .delete(snapshotResources)
      .where(eq(snapshotResources.snapshotId, snapshotId)),
    db.delete(snapshots).where(eq(snapshots.id, snapshotId)),
  ])
}

export async function insertSnapshotResources(
  db: AppDb,
  snapshotId: string,
  resources: NormalizedAzureResource[]
): Promise<void> {
  if (resources.length === 0) return

  // D1 limits bound parameters to 100 per SQL statement; batch single-row inserts.
  const CHUNK_SIZE = 35
  for (let i = 0; i < resources.length; i += CHUNK_SIZE) {
    const chunk = resources.slice(i, i + CHUNK_SIZE)
    const statements = chunk.map((r) =>
      db.insert(snapshotResources).values({
        id: crypto.randomUUID(),
        snapshotId,
        armId: r.armId,
        subscriptionId: r.subscriptionId,
        subscriptionName: r.subscriptionName,
        resourceGroup: r.resourceGroup,
        name: r.name,
        resourceType: r.resourceType,
        serviceCategory: r.serviceCategory,
        location: r.location,
        skuName: r.skuName,
        skuTier: r.skuTier,
        kind: r.kind,
        powerState: r.powerState,
        tagsJson: JSON.stringify(r.tags ?? {}),
        propertiesJson: JSON.stringify(r.properties ?? {}),
        pricingStatus: 'pending',
      })
    )
    await db.batch(statements as [(typeof statements)[0], ...typeof statements])
  }
}

export async function listSnapshotResources(
  db: AppDb,
  snapshotId: string
): Promise<SnapshotResource[]> {
  const rows = await db
    .select()
    .from(snapshotResources)
    .where(eq(snapshotResources.snapshotId, snapshotId))
    .orderBy(
      desc(snapshotResources.monthlyPayg),
      asc(snapshotResources.name)
    )
    .all()
  return rows.map(mapResourceRow)
}

export async function listPendingSnapshotResources(
  db: AppDb,
  snapshotId: string,
  limit: number
): Promise<SnapshotResource[]> {
  const rows = await db
    .select()
    .from(snapshotResources)
    .where(
      and(
        eq(snapshotResources.snapshotId, snapshotId),
        eq(snapshotResources.pricingStatus, 'pending')
      )
    )
    .limit(limit)
    .all()
  return rows.map(mapResourceRow)
}

export async function countPendingSnapshotResources(
  db: AppDb,
  snapshotId: string
): Promise<number> {
  const row = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(snapshotResources)
    .where(
      and(
        eq(snapshotResources.snapshotId, snapshotId),
        eq(snapshotResources.pricingStatus, 'pending')
      )
    )
    .get()
  return row?.cnt ?? 0
}

export async function getSnapshotResource(
  db: AppDb,
  id: string
): Promise<SnapshotResource | null> {
  const row = await db
    .select()
    .from(snapshotResources)
    .where(eq(snapshotResources.id, id))
    .get()
  return row ? mapResourceRow(row) : null
}

export async function getSnapshotResourcesByIds(
  db: AppDb,
  snapshotId: string,
  ids: string[]
): Promise<SnapshotResource[]> {
  if (ids.length === 0) return []
  const results: SnapshotResource[] = []
  const CHUNK_SIZE = 80
  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE)
    const rows = await db
      .select()
      .from(snapshotResources)
      .where(
        and(
          eq(snapshotResources.snapshotId, snapshotId),
          inArray(snapshotResources.id, chunk)
        )
      )
      .all()
    results.push(...rows.map(mapResourceRow))
  }
  return results
}

export async function updateResourceMonitorMetric(
  db: AppDb,
  id: string,
  metric: { name: string; value: number; unit: string }
): Promise<void> {
  await db
    .update(snapshotResources)
    .set({
      monitorMetricName: metric.name,
      monitorMetricValue: metric.value,
      monitorMetricUnit: metric.unit,
    })
    .where(eq(snapshotResources.id, id))
}

export interface ResourcePricingUpdate {
  id: string
  pricingStatus: PricingStatus
  pricingBasis: string | null
  meterName: string | null
  productName: string | null
  unitOfMeasure: string | null
  quantity: number
  unitPricePayg: number
  monthlyPayg: number
  monthlyRi1y: number
  monthlyRi3y: number
  ri1yEligible: boolean
  ri3yEligible: boolean
  ri1yType: CommitmentType
  ri3yType: CommitmentType
  rawRetailItems: RetailPriceItem[]
}

export async function updateResourcePricingBatch(
  db: AppDb,
  updates: ResourcePricingUpdate[]
): Promise<void> {
  if (updates.length === 0) return
  const CHUNK_SIZE = 25
  for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
    const chunk = updates.slice(i, i + CHUNK_SIZE)
    const statements = chunk.map((u) =>
      db
        .update(snapshotResources)
        .set({
          pricingStatus: u.pricingStatus,
          pricingBasis: u.pricingBasis,
          meterName: u.meterName,
          productName: u.productName,
          unitOfMeasure: u.unitOfMeasure,
          quantity: u.quantity,
          unitPricePayg: u.unitPricePayg,
          monthlyPayg: u.monthlyPayg,
          monthlyRi1y: u.monthlyRi1y,
          monthlyRi3y: u.monthlyRi3y,
          ri1yEligible: u.ri1yEligible ? 1 : 0,
          ri3yEligible: u.ri3yEligible ? 1 : 0,
          ri1yType: u.ri1yType,
          ri3yType: u.ri3yType,
          rawRetailItemsJson: JSON.stringify(u.rawRetailItems.slice(0, 12)),
        })
        .where(eq(snapshotResources.id, u.id))
    )
    await db.batch(statements as [(typeof statements)[0], ...typeof statements])
  }
}

export async function resetSnapshotResourcesPending(
  db: AppDb,
  snapshotId: string,
  userId: string,
  opts?: {
    preserveOverrides?: boolean
    currencyCode?: string
    hoursPerMonth?: number
  }
): Promise<void> {
  const snap = await getAccessibleSnapshot(db, snapshotId, userId)
  if (!snap) {
    throw new Error('Snapshot not found or access denied')
  }

  if (opts?.preserveOverrides) {
    await db
      .update(snapshotResources)
      .set({ pricingStatus: 'pending' })
      .where(
        and(
          eq(snapshotResources.snapshotId, snapshotId),
          eq(snapshotResources.isOverridden, 0)
        )
      )
  } else {
    await db
      .update(snapshotResources)
      .set({
        pricingStatus: 'pending',
        isOverridden: 0,
        overrideMonthlyPayg: null,
        overrideQuantity: null,
        overrideNotes: null,
        overrideUpdatedByName: null,
      })
      .where(eq(snapshotResources.snapshotId, snapshotId))
  }

  if (opts?.currencyCode || opts?.hoursPerMonth) {
    await db
      .update(snapshots)
      .set({
        currencyCode: opts.currencyCode ?? snap.currencyCode,
        hoursPerMonth: opts.hoursPerMonth ?? snap.hoursPerMonth,
      })
      .where(eq(snapshots.id, snapshotId))
  }
}

export async function applyResourceOverride(
  db: AppDb,
  resourceId: string,
  userId: string,
  actorName: string,
  input: {
    overrideMonthlyPayg?: number | null
    overrideQuantity?: number | null
    overrideNotes?: string | null
    clearOverride?: boolean
  }
): Promise<SnapshotResource | null> {
  const existing = await getSnapshotResource(db, resourceId)
  if (!existing) return null

  const snap = await getAccessibleSnapshot(db, existing.snapshotId, userId)
  if (!snap) {
    throw new Error('FORBIDDEN: You do not have access to this snapshot.')
  }

  if (input.clearOverride) {
    await db
      .update(snapshotResources)
      .set({
        isOverridden: 0,
        overrideMonthlyPayg: null,
        overrideQuantity: null,
        overrideNotes: null,
        overrideUpdatedByName: null,
        pricingStatus: 'pending',
      })
      .where(eq(snapshotResources.id, resourceId))
    return getSnapshotResource(db, resourceId)
  }

  let nextQuantity = existing.quantity
  let nextMonthlyPayg = existing.monthlyPayg
  let nextMonthlyRi1y = existing.monthlyRi1y
  let nextMonthlyRi3y = existing.monthlyRi3y
  let nextBasis = existing.pricingBasis

  const ri1yRatio =
    existing.monthlyPayg > 0 ? existing.monthlyRi1y / existing.monthlyPayg : 1
  const ri3yRatio =
    existing.monthlyPayg > 0 ? existing.monthlyRi3y / existing.monthlyPayg : 1

  if (
    input.overrideMonthlyPayg !== undefined &&
    input.overrideMonthlyPayg !== null
  ) {
    nextMonthlyPayg = Math.max(0, input.overrideMonthlyPayg)
    nextMonthlyRi1y = existing.ri1yEligible
      ? Number((nextMonthlyPayg * ri1yRatio).toFixed(4))
      : nextMonthlyPayg
    nextMonthlyRi3y = existing.ri3yEligible
      ? Number((nextMonthlyPayg * ri3yRatio).toFixed(4))
      : nextMonthlyPayg
    nextBasis = `Manual monthly override${input.overrideNotes ? `: ${input.overrideNotes}` : ''}`
  } else if (
    input.overrideQuantity !== undefined &&
    input.overrideQuantity !== null
  ) {
    nextQuantity = Math.max(0, input.overrideQuantity)
    nextMonthlyPayg = Number((nextQuantity * existing.unitPricePayg).toFixed(4))
    nextMonthlyRi1y = existing.ri1yEligible
      ? Number((nextMonthlyPayg * ri1yRatio).toFixed(4))
      : nextMonthlyPayg
    nextMonthlyRi3y = existing.ri3yEligible
      ? Number((nextMonthlyPayg * ri3yRatio).toFixed(4))
      : nextMonthlyPayg
    nextBasis = `Manual quantity override (${nextQuantity} ${existing.unitOfMeasure || 'units'})`
  }

  await db
    .update(snapshotResources)
    .set({
      pricingStatus: 'manual_override',
      pricingBasis: nextBasis,
      quantity: nextQuantity,
      monthlyPayg: nextMonthlyPayg,
      monthlyRi1y: nextMonthlyRi1y,
      monthlyRi3y: nextMonthlyRi3y,
      isOverridden: 1,
      overrideMonthlyPayg: input.overrideMonthlyPayg ?? null,
      overrideQuantity: input.overrideQuantity ?? null,
      overrideNotes: input.overrideNotes ?? null,
      overrideUpdatedByName: actorName,
    })
    .where(eq(snapshotResources.id, resourceId))

  await recomputeSnapshotTotals(db, existing.snapshotId, userId)
  return getSnapshotResource(db, resourceId)
}

export async function recomputeSnapshotTotals(
  db: AppDb,
  snapshotId: string,
  userId: string
): Promise<SnapshotSummary | null> {
  const agg = await db
    .select({
      resourceCount: sql<number>`count(*)`,
      subscriptionCount: sql<number>`count(distinct ${snapshotResources.subscriptionId})`,
      pricedCount: sql<number>`sum(case when ${snapshotResources.pricingStatus} in ('exact', 'manual_override') then 1 else 0 end)`,
      estimatedCount: sql<number>`sum(case when ${snapshotResources.pricingStatus} in ('monitor_estimated', 'assumption_estimated') then 1 else 0 end)`,
      unmappedCount: sql<number>`sum(case when ${snapshotResources.pricingStatus} = 'unmapped' then 1 else 0 end)`,
      freeCount: sql<number>`sum(case when ${snapshotResources.pricingStatus} = 'free' then 1 else 0 end)`,
      totalMonthlyPayg: sql<number>`coalesce(sum(${snapshotResources.monthlyPayg}), 0)`,
      totalMonthlyRi1y: sql<number>`coalesce(sum(${snapshotResources.monthlyRi1y}), 0)`,
      totalMonthlyRi3y: sql<number>`coalesce(sum(${snapshotResources.monthlyRi3y}), 0)`,
    })
    .from(snapshotResources)
    .where(eq(snapshotResources.snapshotId, snapshotId))
    .get()

  if (!agg) return null

  await db
    .update(snapshots)
    .set({
      subscriptionCount: agg.subscriptionCount ?? 0,
      resourceCount: agg.resourceCount ?? 0,
      pricedCount: agg.pricedCount ?? 0,
      estimatedCount: agg.estimatedCount ?? 0,
      unmappedCount: agg.unmappedCount ?? 0,
      freeCount: agg.freeCount ?? 0,
      totalMonthlyPayg: Number((agg.totalMonthlyPayg ?? 0).toFixed(2)),
      totalMonthlyRi1y: Number((agg.totalMonthlyRi1y ?? 0).toFixed(2)),
      totalMonthlyRi3y: Number((agg.totalMonthlyRi3y ?? 0).toFixed(2)),
    })
    .where(eq(snapshots.id, snapshotId))

  return getAccessibleSnapshot(db, snapshotId, userId)
}

// =========================================================
// Shared Public Retail Price Cache
// =========================================================

export async function getCachedPrices(
  db: AppDb,
  cacheKey: string,
  maxAgeMs = 24 * 60 * 60 * 1000
): Promise<RetailPriceItem[] | null> {
  const row = await db
    .select({
      itemsJson: priceCache.itemsJson,
      fetchedAt: priceCache.fetchedAt,
    })
    .from(priceCache)
    .where(eq(priceCache.cacheKey, cacheKey))
    .get()

  if (!row) return null

  const fetchedMs = Date.parse(row.fetchedAt)
  if (!Number.isFinite(fetchedMs) || Date.now() - fetchedMs > maxAgeMs) {
    return null
  }
  return safeJsonParse<RetailPriceItem[]>(row.itemsJson, [])
}

export async function setCachedPrices(
  db: AppDb,
  cacheKey: string,
  currencyCode: string,
  items: RetailPriceItem[]
): Promise<void> {
  const fetchedAt = new Date().toISOString()
  const itemsJson = JSON.stringify(items)
  await db
    .insert(priceCache)
    .values({
      cacheKey,
      currencyCode,
      itemsJson,
      fetchedAt,
    })
    .onConflictDoUpdate({
      target: priceCache.cacheKey,
      set: {
        currencyCode,
        itemsJson,
        fetchedAt,
      },
    })
}
