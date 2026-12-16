import { eq } from 'drizzle-orm'
import type { Database } from '../../db/client.ts'
import { expensePhotos, expenses, groupDeletions, groupMembers, groups, people, syncStatus } from '../../db/schema.ts'
import type { GroupSummary } from './types.ts'

/** Counts for every group on the device, deleted ones included. */
export async function summarizeGroups(db: Database, userId: string): Promise<GroupSummary[]> {
  const [allGroups, members, allExpenses, photos, deletions, synced] = await Promise.all([
    db.select().from(groups),
    db
      .select({ groupId: groupMembers.groupId, email: people.email, deletedAt: groupMembers.deletedAt })
      .from(groupMembers)
      .innerJoin(people, eq(people.id, groupMembers.personId)),
    db.select({ groupId: expenses.groupId, deletedAt: expenses.deletedAt }).from(expenses),
    db
      .select({ groupId: expenses.groupId })
      .from(expensePhotos)
      .innerJoin(expenses, eq(expenses.id, expensePhotos.expenseId)),
    db.select().from(groupDeletions),
    db.select().from(syncStatus),
  ])
  return allGroups.map((group) => {
    const live = members.filter((member) => member.groupId === group.id && !member.deletedAt)
    const own = allExpenses.filter((expense) => expense.groupId === group.id)
    return {
      id: group.id,
      name: group.name,
      createdByYou: group.createdBy === userId,
      deletedHere: deletions.some((deletion) => deletion.groupId === group.id && !deletion.deletedAt),
      members: live.length,
      membersWithEmail: live.filter((member) => member.email).length,
      expenses: own.length,
      deletedExpenses: own.filter((expense) => expense.deletedAt).length,
      photos: photos.filter((photo) => photo.groupId === group.id).length,
      lastSyncedAt: synced.find((status) => status.scope === `group:${group.id}`)?.lastSyncedAt ?? null,
    }
  })
}
