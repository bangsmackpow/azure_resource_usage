import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { z } from 'zod'
import { requireAuth, resolveAppBaseUrl } from '@/server/auth'
import { getDb } from '@/server/db/client'
import {
  acceptTeamInvitation,
  createTeam,
  createTeamInvitation,
  declineTeamInvitation,
  deleteTeam,
  listPendingInvitationsForEmail,
  listUserTeams,
  removeTeamMember,
  revokeTeamInvitation,
  updateTeam,
  updateTeamMemberRole,
} from '@/server/db/queries'
import { sendTeamInvitationEmail } from '@/server/email'

export const listTeamsFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { user } = await requireAuth()
    const db = getDb()
    const [teams, pendingInvitations] = await Promise.all([
      listUserTeams(db, user.id),
      listPendingInvitationsForEmail(db, user.email),
    ])
    return { teams, pendingInvitations }
  }
)

export const createTeamFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      name: z.string().min(2, 'Team name must be at least 2 characters').max(80),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const team = await createTeam(db, user.id, { name: data.name })
    return { team }
  })

export const updateTeamFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      teamId: z.string().min(1),
      name: z.string().min(2).max(80).optional(),
      brandCustomerName: z.string().max(160).nullable().optional(),
      brandPreparedBy: z.string().max(160).nullable().optional(),
      brandLogoDataUrl: z.string().max(350000).nullable().optional(),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const team = await updateTeam(db, data.teamId, user.id, {
      name: data.name,
      brandCustomerName: data.brandCustomerName,
      brandPreparedBy: data.brandPreparedBy,
      brandLogoDataUrl: data.brandLogoDataUrl,
    })
    return { team }
  })

export const deleteTeamFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      teamId: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    await deleteTeam(db, data.teamId, user.id)
    return { ok: true }
  })

export const inviteTeamMemberFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      teamId: z.string().min(1),
      email: z.string().email('Enter a valid email address'),
      role: z.enum(['admin', 'member']).default('member'),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()

    const { invitation, teamName, inviterName } = await createTeamInvitation(
      db,
      {
        teamId: data.teamId,
        email: data.email,
        role: data.role,
        invitedByUserId: user.id,
      }
    )

    let req: Request | undefined
    try {
      req = getRequest()
    } catch {
      req = undefined
    }
    const baseUrl = resolveAppBaseUrl(req)
    const acceptUrl = `${baseUrl}/teams?accept=${encodeURIComponent(invitation.token)}`

    const emailResult = await sendTeamInvitationEmail({
      to: invitation.email,
      teamName,
      inviterName,
      acceptUrl,
    })

    return {
      invitation,
      emailSent: emailResult.sent,
      emailError: emailResult.error,
    }
  })

export const revokeTeamInvitationFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      teamId: z.string().min(1),
      invitationId: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    await revokeTeamInvitation(db, {
      teamId: data.teamId,
      invitationId: data.invitationId,
      actorUserId: user.id,
    })
    return { ok: true }
  })

export const acceptTeamInvitationFn = createServerFn({ method: 'POST' })
  .validator(
    z
      .object({
        invitationId: z.string().min(1).optional(),
        token: z.string().min(1).optional(),
      })
      .refine((v) => Boolean(v.invitationId || v.token), {
        message: 'Invitation ID or token is required',
      })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    const res = await acceptTeamInvitation(db, {
      invitationId: data.invitationId,
      token: data.token,
      userId: user.id,
      userEmail: user.email,
    })
    return res
  })

export const declineTeamInvitationFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      invitationId: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    await declineTeamInvitation(db, {
      invitationId: data.invitationId,
      userEmail: user.email,
    })
    return { ok: true }
  })

export const removeTeamMemberFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      teamId: z.string().min(1),
      targetUserId: z.string().min(1),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    await removeTeamMember(db, {
      teamId: data.teamId,
      actorUserId: user.id,
      targetUserId: data.targetUserId,
    })
    return { ok: true }
  })

export const updateTeamMemberRoleFn = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      teamId: z.string().min(1),
      targetUserId: z.string().min(1),
      role: z.enum(['owner', 'admin', 'member']),
    })
  )
  .handler(async ({ data }) => {
    const { user } = await requireAuth()
    const db = getDb()
    await updateTeamMemberRole(db, {
      teamId: data.teamId,
      actorUserId: user.id,
      targetUserId: data.targetUserId,
      role: data.role,
    })
    return { ok: true }
  })
