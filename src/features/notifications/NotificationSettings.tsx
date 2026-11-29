import { use, useState } from 'react'
import { remindTime, setRemindTime } from '@/core/store/reminders'
import { Switch } from '@/ui'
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
