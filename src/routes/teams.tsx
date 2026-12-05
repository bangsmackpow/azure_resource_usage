import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import {
  CheckCircle2,
  Loader2,
  MailPlus,
  Palette,
  Plus,
  Save,
  Shield,
  Trash2,
  UserMinus,
  Users,
  XCircle,
} from 'lucide-react'
import type { TeamRole, TeamSummary } from '@/lib/types'
import {
  acceptTeamInvitationFn,
  createTeamFn,
  declineTeamInvitationFn,
  deleteTeamFn,
  inviteTeamMemberFn,
  listTeamsFn,
  removeTeamMemberFn,
  revokeTeamInvitationFn,
  updateTeamFn,
  updateTeamMemberRoleFn,
} from '@/server/fns/teams'

const searchSchema = z.object({
  accept: z.string().optional(),
})

export const Route = createFileRoute('/teams')({
  validateSearch: searchSchema,
  component: TeamsPage,
})

function TeamEditorCard({
  team,
  currentUserId,
  onMutated,
  onNotice,
}: {
  team: TeamSummary
  currentUserId: string
  onMutated: () => Promise<void>
  onNotice: (msg: string, isError?: boolean) => void
}) {
  const canManage = team.role === 'owner' || team.role === 'admin'
  const isOwner = team.role === 'owner'

  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member')
  const [teamName, setTeamName] = useState(team.name)
  const [brandCustomerName, setBrandCustomerName] = useState(
    team.brandCustomerName ?? ''
  )
  const [brandPreparedBy, setBrandPreparedBy] = useState(
    team.brandPreparedBy ?? ''
  )
  const [brandLogoDataUrl, setBrandLogoDataUrl] = useState<string | null>(
    team.brandLogoDataUrl
  )

  useEffect(() => {
    setTeamName(team.name)
    setBrandCustomerName(team.brandCustomerName ?? '')
    setBrandPreparedBy(team.brandPreparedBy ?? '')
    setBrandLogoDataUrl(team.brandLogoDataUrl)
  }, [team])

  const inviteMutation = useMutation({
    mutationFn: () =>
      inviteTeamMemberFn({
        data: {
          teamId: team.id,
          email: inviteEmail.trim(),
          role: inviteRole,
        },
      }),
    onSuccess: async (res) => {
      setInviteEmail('')
      await onMutated()
      if (res.emailSent) {
        onNotice(`Invitation emailed to ${res.invitation.email}.`)
      } else {
        onNotice(
          `Invitation saved for ${res.invitation.email}. They will also see it when signing in under Teams (email delivery skipped locally).`
        )
      }
    },
    onError: (err) => {
      onNotice(
        err instanceof Error ? err.message : 'Could not send invitation',
        true
      )
    },
  })

  const updateTeamMutation = useMutation({
    mutationFn: () =>
      updateTeamFn({
        data: {
          teamId: team.id,
          name: teamName.trim() || team.name,
          brandCustomerName: brandCustomerName.trim() || null,
          brandPreparedBy: brandPreparedBy.trim() || null,
          brandLogoDataUrl,
        },
      }),
    onSuccess: async () => {
      await onMutated()
      onNotice(`Saved settings & branding for ${teamName.trim() || team.name}.`)
    },
    onError: (err) => {
      onNotice(
        err instanceof Error ? err.message : 'Failed to update team',
        true
      )
    },
  })

  const revokeMutation = useMutation({
    mutationFn: (invitationId: string) =>
      revokeTeamInvitationFn({ data: { teamId: team.id, invitationId } }),
    onSuccess: onMutated,
  })

  const removeMemberMutation = useMutation({
    mutationFn: (targetUserId: string) =>
      removeTeamMemberFn({ data: { teamId: team.id, targetUserId } }),
    onSuccess: async () => {
      await onMutated()
      onNotice(
        'Team membership updated. Any snapshots created by that user remain private in their own account.'
      )
    },
    onError: (err) => {
      onNotice(
        err instanceof Error ? err.message : 'Could not update member',
        true
      )
    },
  })

  const roleMutation = useMutation({
    mutationFn: (payload: { targetUserId: string; role: TeamRole }) =>
      updateTeamMemberRoleFn({
        data: { teamId: team.id, ...payload },
      }),
    onSuccess: onMutated,
    onError: (err) => {
      onNotice(
        err instanceof Error ? err.message : 'Could not change role',
        true
      )
    },
  })

  const deleteTeamMutation = useMutation({
    mutationFn: () => deleteTeamFn({ data: { teamId: team.id } }),
    onSuccess: async () => {
      await onMutated()
      onNotice(
        `Deleted team "${team.name}". Previously shared reports remain privately with their owners.`
      )
    },
    onError: (err) => {
      onNotice(
        err instanceof Error ? err.message : 'Could not delete team',
        true
      )
    },
  })

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 250 * 1024) {
      onNotice('Please choose a PNG or JPEG logo smaller than 250 KB.', true)
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBrandLogoDataUrl(reader.result)
      }
    }
    reader.readAsDataURL(file)
  }

  return (
    <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">{team.name}</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-slate-700">
              {team.role}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {team.memberCount} member{team.memberCount === 1 ? '' : 's'} ·
            Shared reports only — Azure Service Principal credentials are never
            shared.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={removeMemberMutation.isPending}
            onClick={() => {
              if (
                window.confirm(
                  `Leave "${team.name}"? Any snapshots you created will remain private in your account.`
                )
              ) {
                removeMemberMutation.mutate(currentUserId)
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <UserMinus className="h-3.5 w-3.5" />
            Leave Team
          </button>
          {isOwner ? (
            <button
              type="button"
              disabled={deleteTeamMutation.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    `Delete "${team.name}"? All shared reports will return to their owners' private workspaces.`
                  )
                ) {
                  deleteTeamMutation.mutate()
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Team
            </button>
          ) : null}
        </div>
      </div>

      {/* Invite Form (Owner/Admin) */}
      {canManage ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!inviteEmail.trim()) return
            inviteMutation.mutate()
          }}
          className="rounded-lg border border-slate-200 bg-slate-50 p-4"
        >
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
            <MailPlus className="h-4 w-4 text-sky-600" />
            Invite Teammate by Email
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="colleague@company.com"
              className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
            />
            <select
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(e.target.value as 'member' | 'admin')
              }
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              disabled={inviteMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {inviteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <MailPlus className="h-4 w-4" />
              )}
              Send Invite
            </button>
          </div>
        </form>
      ) : null}

      {/* Members Table */}
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Team Members
        </h3>
        <div className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
          {team.members.map((m) => (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-900">
                  {m.name}
                  {m.userId === currentUserId ? (
                    <span className="ml-1.5 text-xs text-slate-400">(you)</span>
                  ) : null}
                </div>
                <div className="text-xs text-slate-500">{m.email}</div>
              </div>
              <div className="flex items-center gap-2">
                {isOwner && m.userId !== currentUserId ? (
                  <select
                    value={m.role}
                    onChange={(e) =>
                      roleMutation.mutate({
                        targetUserId: m.userId,
                        role: e.target.value as TeamRole,
                      })
                    }
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                    <option value="owner">Owner</option>
                  </select>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-700">
                    {m.role}
                  </span>
                )}

                {canManage &&
                m.userId !== currentUserId &&
                m.role !== 'owner' ? (
                  <button
                    type="button"
                    onClick={() => removeMemberMutation.mutate(m.userId)}
                    title="Remove from team"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Pending Invitations (Owner/Admin) */}
      {canManage && team.pendingInvitations.length > 0 ? (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Pending Email Invitations
          </h3>
          <div className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
            {team.pendingInvitations.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <div>
                  <div className="font-medium text-slate-800">{inv.email}</div>
                  <div className="text-xs text-slate-500">
                    Invited as {inv.role} by {inv.invitedByName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => revokeMutation.mutate(inv.id)}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Team Report Branding */}
      <div className="border-t border-slate-200 pt-5">
        <div className="flex items-center gap-2">
          <Palette className="h-4 w-4 text-sky-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            Team Report Branding
          </h3>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Optional branding available when exporting team-shared reports (reports
          default to generic PocketCloud branding).
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Team Name
            </label>
            <input
              type="text"
              disabled={!canManage}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Default Customer / Client Name
            </label>
            <input
              type="text"
              disabled={!canManage}
              value={brandCustomerName}
              onChange={(e) => setBrandCustomerName(e.target.value)}
              placeholder="e.g. Acme Cloud Practice"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Prepared By Label
            </label>
            <input
              type="text"
              disabled={!canManage}
              value={brandPreparedBy}
              onChange={(e) => setBrandPreparedBy(e.target.value)}
              placeholder="e.g. Cloud Architecture Team"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Team Logo (PNG / JPEG)
            </label>
            <div className="mt-1 flex items-center gap-3">
              {canManage ? (
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleLogoUpload}
                  className="text-xs text-slate-600"
                />
              ) : null}
              {brandLogoDataUrl ? (
                <div className="flex items-center gap-2">
                  <img
                    src={brandLogoDataUrl}
                    alt="Team logo"
                    className="h-8 rounded border border-slate-200 bg-slate-900 p-1"
                  />
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => setBrandLogoDataUrl(null)}
                      className="text-xs text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              ) : (
                <span className="text-xs text-slate-400">No logo</span>
              )}
            </div>
          </div>
        </div>

        {canManage ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              disabled={updateTeamMutation.isPending}
              onClick={() => updateTeamMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {updateTeamMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save Team Settings
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function TeamsPage() {
  const { accept: acceptToken } = Route.useSearch()
  const navigate = useNavigate()
  const { session } = Route.useRouteContext()
  const queryClient = useQueryClient()

  const [newTeamName, setNewTeamName] = useState('')
  const [notice, setNotice] = useState<{ text: string; isError?: boolean } | null>(
    null
  )
  const [handledToken, setHandledToken] = useState<string | null>(null)

  const teamsQuery = useQuery({
    queryKey: ['teams'],
    queryFn: () => listTeamsFn(),
  })

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['teams'] })
    await queryClient.invalidateQueries({ queryKey: ['snapshots'] })
  }

  const acceptMutation = useMutation({
    mutationFn: (payload: { invitationId?: string; token?: string }) =>
      acceptTeamInvitationFn({ data: payload }),
    onSuccess: async () => {
      await refreshAll()
      setNotice({ text: 'Joined team! Shared team reports are now visible.' })
    },
    onError: (err) => {
      setNotice({
        text: err instanceof Error ? err.message : 'Could not accept invitation',
        isError: true,
      })
    },
  })

  const declineMutation = useMutation({
    mutationFn: (invitationId: string) =>
      declineTeamInvitationFn({ data: { invitationId } }),
    onSuccess: refreshAll,
  })

  const createMutation = useMutation({
    mutationFn: () => createTeamFn({ data: { name: newTeamName.trim() } }),
    onSuccess: async (res) => {
      setNewTeamName('')
      await refreshAll()
      setNotice({ text: `Created team "${res.team.name}".` })
    },
    onError: (err) => {
      setNotice({
        text: err instanceof Error ? err.message : 'Could not create team',
        isError: true,
      })
    },
  })

  useEffect(() => {
    if (acceptToken && handledToken !== acceptToken) {
      setHandledToken(acceptToken)
      acceptMutation.mutate({ token: acceptToken })
      void navigate({ to: '/teams', search: {}, replace: true })
    }
  }, [acceptToken, handledToken, acceptMutation, navigate])

  const teams = teamsQuery.data?.teams ?? []
  const pendingInvitations = teamsQuery.data?.pendingInvitations ?? []

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Teams &amp; Shared Reports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Collaborate with colleagues on shared cloud cost analyses while
            keeping your Azure credentials private.
          </p>
        </div>
      </div>

      {notice ? (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm ${
            notice.isError
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* Pending Invitations */}
      {pendingInvitations.length > 0 ? (
        <div className="rounded-xl border border-sky-200 bg-sky-50 p-5">
          <h2 className="text-sm font-semibold text-sky-950">
            Pending Team Invitations
          </h2>
          <div className="mt-3 space-y-2">
            {pendingInvitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-white px-4 py-3 text-sm"
              >
                <div>
                  <div className="font-semibold text-slate-900">
                    {inv.teamName}
                  </div>
                  <div className="text-xs text-slate-500">
                    Invited as <span className="capitalize">{inv.role}</span> by{' '}
                    {inv.invitedByName}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={acceptMutation.isPending}
                    onClick={() =>
                      acceptMutation.mutate({ invitationId: inv.id })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={declineMutation.isPending}
                    onClick={() => declineMutation.mutate(inv.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Create Team */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!newTeamName.trim()) return
          createMutation.mutate()
        }}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Users className="h-4 w-4 text-sky-600" />
          Create a Team
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            required
            minLength={2}
            maxLength={80}
            value={newTeamName}
            onChange={(e) => setNewTeamName(e.target.value)}
            placeholder="e.g. Cloud Advisory Practice"
            className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {createMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Create Team
          </button>
        </div>
      </form>

      {/* Privacy Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-100/80 px-4 py-3 text-xs text-slate-600">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <span>
          Joining a team grants access only to snapshots explicitly shared with
          that team. Your Azure Service Principal credentials remain strictly
          private to your account.
        </span>
      </div>

      {/* Team List */}
      {teamsQuery.isLoading ? (
        <div className="flex h-32 items-center justify-center text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading teams...
        </div>
      ) : teams.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          You don&apos;t belong to any teams yet. Create a team above or ask a
          colleague to invite your email ({session.user?.email}).
        </div>
      ) : (
        <div className="space-y-6">
          {teams.map((team) => (
            <TeamEditorCard
              key={team.id}
              team={team}
              currentUserId={session.user?.id ?? ''}
              onMutated={refreshAll}
              onNotice={(text, isError) => setNotice({ text, isError })}
            />
          ))}
        </div>
      )}
    </div>
  )
}
