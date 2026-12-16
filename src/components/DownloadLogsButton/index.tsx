import { App, Button } from 'antd'
import { useState } from 'react'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { Icon } from '../Icon'
import { downloadLogs } from './utils.ts'

/** Saves the device's log file (PRD 5.12), to attach to a bug report. */
export function DownloadLogsButton() {
  const user = useCurrentUser()
  const { message } = App.useApp()
  const [busy, setBusy] = useState(false)

  async function handleClick() {
    setBusy(true)
    try {
      await downloadLogs(user?.personId ?? '')
    } catch {
      message.error("Couldn't make the log file. Please try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button icon={<Icon name="download" />} loading={busy} onClick={handleClick}>
      Download logs
    </Button>
  )
}
