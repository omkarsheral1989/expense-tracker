import type { StoredLine } from '../logFileService/types.ts'
import type { Environment, GroupSummary } from './types.ts'

/** One line of the file: time, level, part, message and its fields. */
export function formatLine({ at, level, scope, message, fields }: StoredLine): string {
  const details = Object.keys(fields).length ? ` ${JSON.stringify(fields)}` : ''
  return `${at} ${level.toUpperCase()} [${scope}] ${message}${details}`
}

function formatGroup(group: GroupSummary): string {
  return [
    `- "${group.name}" (${group.id})`,
    group.createdByYou ? 'created by you' : 'created by someone else',
    `members ${group.members} (${group.membersWithEmail} with an email)`,
    `expenses ${group.expenses} (${group.deletedExpenses} deleted)`,
    `photos ${group.photos}`,
    `last synced ${group.lastSyncedAt?.toISOString() ?? 'never'}`,
    ...(group.deletedHere ? ['deleted on this device'] : []),
  ].join(' | ')
}

/** The whole file: the app and browser, the groups on the device, then the log, oldest first. */
export function formatReport(environment: Environment, groups: GroupSummary[] | null, lines: StoredLine[]): string {
  return [
    'OwnLedger logs',
    `Version: ${environment.version}`,
    `Created: ${environment.createdAt.toISOString()}`,
    `Browser: ${environment.userAgent}`,
    `Installed app: ${environment.installed} | Online: ${environment.online}`,
    `Storage: ${environment.storage ?? 'unknown'}`,
    '',
    'Groups on this device',
    ...(groups === null ? ['(could not be read)'] : groups.length ? groups.map(formatGroup) : ['(none)']),
    '',
    `Log (${lines.length} lines, oldest first)`,
    ...lines.map(formatLine),
    '',
  ].join('\n')
}

/** Such as `ownledger-logs-2026-12-16-2205.txt`, in the device's own time. */
export function reportFileName(at: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`
  return `ownledger-logs-${day}-${two(at.getHours())}${two(at.getMinutes())}.txt`
}
