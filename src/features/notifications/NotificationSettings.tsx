import { use, useState } from 'react'
import { remindTime, setRemindTime } from '@/core/store/reminders'
import { Switch, toast } from '@/ui'
import { disablePush, enablePush, pushOn, pushSupported } from './push'
import { setSystem, systemOn } from './alerts'
import { loadNotifMessages, nt } from './i18n'
import './notifications.css'

/** Settings → Notifications (M10-02, ST-09): device notifications and the default reminder time. */
export default function NotificationSettings() {
  use(loadNotifMessages())
  const supported = typeof Notification !== 'undefined'
  const [on, setOn] = useState(systemOn)
  const [blocked, setBlocked] = useState(supported && Notification.permission === 'denied')
  const [time, setTime] = useState(remindTime)
  const toggle = async (next: boolean) => {
    if (!next) {
      setSystem(false)
      return setOn(false)
    }
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
    setBlocked(p === 'denied')
    setSystem(p === 'granted')
    setOn(p === 'granted')
  }
  return (
    <section className="card" data-notification-settings>
      <h2>{nt('notif.settings')}</h2>
      {supported ? (
        <>
          <Switch checked={on} label={nt('notif.system')} onChange={(v) => void toggle(v)} disabled={blocked} />
          <p className="muted small">{blocked ? nt('notif.blocked') : nt('notif.systemHint')}</p>
        </>
      ) : (
        <p className="muted small">{nt('notif.unsupported')}</p>
      )}
      <PushSwitch />
      <label className="settings-row">
        <span>{nt('notif.defaultTime')}</span>
        <input
          type="time"
          aria-label={nt('notif.defaultTime')}
          value={time}
          onChange={(e) => {
            if (!e.target.value) return
            setTime(e.target.value)
            setRemindTime(e.target.value)
          }}
        />
      </label>
      <p className="muted small">{nt('notif.defaultTimeHint')}</p>
    </section>
  )
}

/** Pushes while the app is closed (M10-03). */
function PushSwitch() {
  const [on, setOn] = useState(pushOn)
  const [busy, setBusy] = useState(false)
  if (!pushSupported()) return <p className="muted small">{nt('notif.pushUnsupported')}</p>
  return (
    <>
      <Switch
        checked={on}
        disabled={busy}
        label={nt('notif.push')}
        onChange={(next) => {
          setBusy(true)
          void (next ? enablePush() : disablePush().then(() => false))
            .then((ok) => {
              setOn(!!ok)
              // asked but not allowed: say how to allow it
              if (next && !ok) toast(nt('notif.blocked'), { tone: 'error' })
            })
            .catch((e: unknown) =>
              toast(nt('notif.pushFailed', { error: e instanceof Error ? e.message : String(e) }), { tone: 'error' }),
            )
            .finally(() => setBusy(false))
        }}
      />
      <p className="muted small">{nt('notif.pushHint')}</p>
    </>
  )
}
