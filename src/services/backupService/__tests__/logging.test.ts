import { describe, expect, it } from 'vitest'
import { captureLogs } from '../../../testing/logs.ts'
import { backupService } from '../index.ts'

const logs = captureLogs()
const groupId = '11111111-1111-4111-8111-111111111111'

describe('a file that is not valid is logged', () => {
  it('says which parts of a backup did not pass, never their values', () => {
    expect(backupService.parse(JSON.stringify({ app: 'secret words' }))).toBeNull()

    expect(logs.lines[0]).toMatchObject({ level: 'warn', message: 'Backup file not valid' })
    expect(logs.lines[0].fields.reason).toContain('app ')
    expect(JSON.stringify(logs.lines)).not.toContain('secret words')
  })

  it('says a backup or a member file is not JSON', () => {
    backupService.parse('{')
    backupService.parseGroupFile('{', groupId)

    expect(logs.lines.map((line) => [line.message, line.fields.reason])).toEqual([
      ['Backup file not valid', 'not JSON'],
      ['Member file not valid', 'not JSON'],
    ])
  })

  it('says which group a bad member file was for', () => {
    backupService.parseGroupFile('{}', groupId)

    expect(logs.lines[0]).toMatchObject({ message: 'Member file not valid', fields: { groupId, size: 2 } })
  })
})
