import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logService } from '../../logService'
import { MAX_LOG_LINES } from '../constants.ts'
import { logFileService } from '../index.ts'

const log = logService.scope('sync')

beforeEach(async () => {
  logFileService.stop()
  await logFileService.clear()
  logFileService.start()
})
afterEach(() => logFileService.stop())

describe('logFileService', () => {
  it('keeps every line on the device, debug ones too although the flag is off', async () => {
    log.debug('Drive request done', { status: 200 })
    log.error('Step failed', { problem: 'step' })

    const lines = await logFileService.lines()

    expect(lines.map(({ level, scope, message, fields }) => ({ level, scope, message, fields }))).toEqual([
      { level: 'debug', scope: 'sync', message: 'Drive request done', fields: { status: 200 } },
      { level: 'error', scope: 'sync', message: 'Step failed', fields: { problem: 'step' } },
    ])
    expect(Date.parse(lines[0].at)).not.toBeNaN()
  })

  it('keeps the lines as the console shows them: no personal data', async () => {
    log.info('Person added', { name: 'Priya', reason: 'no access for priya@gmail.com' })

    expect((await logFileService.lines())[0].fields).toEqual({ reason: 'no access for [email]' })
  })

  it('drops the oldest lines past the limit', async () => {
    for (let n = 0; n < MAX_LOG_LINES + 5; n++) log.info('Line', { n })

    const lines = await logFileService.lines()

    expect(lines).toHaveLength(MAX_LOG_LINES)
    expect(lines[0].fields).toEqual({ n: 5 })
    expect(lines.at(-1)?.fields).toEqual({ n: MAX_LOG_LINES + 4 })
  })

  it('keeps nothing once stopped', async () => {
    logFileService.stop()
    log.info('Not kept')

    expect(await logFileService.lines()).toEqual([])
  })

  it('never throws when a line cannot be written', async () => {
    const broken = vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
      throw new Error('full')
    })
    log.info('Lost')

    expect(await logFileService.lines()).toEqual([])
    broken.mockRestore()
    log.info('Kept')
    expect((await logFileService.lines()).map((line) => line.message)).toEqual(['Kept'])
  })
})
