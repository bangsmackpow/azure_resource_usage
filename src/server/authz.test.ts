import { describe, expect, it } from 'vitest'
import { buildGenericBranding } from '@/lib/types'
import {
  canDeleteTeam,
  canManageSnapshot,
  canManageTeam,
  canViewOrEditSnapshot,
} from '@/server/authz'

describe('PocketCloud authorization & branding helpers', () => {
  const userTeams = new Set(['team-alpha'])

  it('allows owners to view, edit, and manage private and shared snapshots', () => {
    const privateSnap = { ownerUserId: 'user-1', teamId: null }
    const sharedSnap = { ownerUserId: 'user-1', teamId: 'team-alpha' }

    expect(canViewOrEditSnapshot(privateSnap, 'user-1', userTeams)).toBe(true)
    expect(canManageSnapshot(privateSnap, 'user-1')).toBe(true)

    expect(canViewOrEditSnapshot(sharedSnap, 'user-1', userTeams)).toBe(true)
    expect(canManageSnapshot(sharedSnap, 'user-1')).toBe(true)
  })

  it('allows teammates to view and edit shared snapshots, but not manage or access private ones', () => {
    const ownersPrivateSnap = { ownerUserId: 'user-2', teamId: null }
    const sharedTeamSnap = { ownerUserId: 'user-2', teamId: 'team-alpha' }
    const otherTeamSnap = { ownerUserId: 'user-2', teamId: 'team-beta' }

    expect(
      canViewOrEditSnapshot(ownersPrivateSnap, 'user-1', userTeams)
    ).toBe(false)
    expect(canViewOrEditSnapshot(sharedTeamSnap, 'user-1', userTeams)).toBe(
      true
    )
    expect(canManageSnapshot(sharedTeamSnap, 'user-1')).toBe(false)
    expect(canViewOrEditSnapshot(otherTeamSnap, 'user-1', userTeams)).toBe(
      false
    )
  })

  it('enforces team role permissions', () => {
    expect(canManageTeam('owner')).toBe(true)
    expect(canManageTeam('admin')).toBe(true)
    expect(canManageTeam('member')).toBe(false)

    expect(canDeleteTeam('owner')).toBe(true)
    expect(canDeleteTeam('admin')).toBe(false)
    expect(canDeleteTeam('member')).toBe(false)
  })

  it('produces generic PocketCloud defaults for unbranded reports', () => {
    expect(buildGenericBranding('Q1 Cloud Review')).toEqual({
      customerName: 'Q1 Cloud Review',
      preparedBy: 'PocketCloud · Built by Vets',
      logoDataUrl: null,
    })
  })
})
