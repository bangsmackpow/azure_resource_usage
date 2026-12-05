import type { TeamRole } from '@/lib/types'

export function canViewOrEditSnapshot(
  snapshot: { ownerUserId: string; teamId: string | null },
  userId: string,
  userTeamIds: ReadonlySet<string>
): boolean {
  if (snapshot.ownerUserId === userId) return true
  if (snapshot.teamId && userTeamIds.has(snapshot.teamId)) return true
  return false
}

export function canManageSnapshot(
  snapshot: { ownerUserId: string },
  userId: string
): boolean {
  return snapshot.ownerUserId === userId
}

export function canManageTeam(role: TeamRole): boolean {
  return role === 'owner' || role === 'admin'
}

export function canDeleteTeam(role: TeamRole): boolean {
  return role === 'owner'
}
