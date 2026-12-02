'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Save, Bell, ClipboardList, Database, Shield, Server, Info, BookOpen, Check, Loader2, AlertCircle, Eye, EyeOff, Mail, Send, Settings as SettingsIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AppSettings } from '@/lib/settings-store'
import AuditLogPanel from '@/components/settings/AuditLogPanel'
import AboutPanel from '@/components/settings/AboutPanel'

const TABS = [
  { id: 'general', label: 'General', icon: SettingsIcon },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'data', label: 'Data', icon: Database },
  { id: 'audit', label: 'Audit Log', icon: ClipboardList },
  { id: 'about', label: 'About', icon: Info },
] as const
type TabId = typeof TABS[number]['id']

const fetcher = (url: string) => fetch(url).then(r => r.json())
type SecretField = 'slackWebhookUrl' | 'teamsWebhookUrl' | 'customWebhookUrl' | 'smtpPassword'
type SettingsResponse = AppSettings & {
  adminEmail: string
  currentPort: string
  secretsConfigured: Record<SecretField, boolean>
  notificationDelivery: { pending: number; retrying: number; oldestPendingAt: string | null; lastError: string | null }
}

// ── Layout helpers ────────────────────────────────────────────────────────────

function Section({ title, icon: Icon, badge, children }: {
  title: string; icon: React.ElementType; badge?: string; children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-2">
        <Icon size={15} className="text-cyan-400" />
        <h3 className="text-sm font-bold text-white">{title}</h3>
        {badge && (
          <span className="ml-auto text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-500 font-medium">{badge}</span>
        )}
      </div>
      <div className="p-5 space-y-4">{children}</div>
    </div>
  )
}

function Field({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
      <div className="sm:w-60 flex-shrink-0">
        <p className="text-sm font-medium text-white">{label}</p>
        {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
      </div>
      <div className="flex-1">{children}</div>
    </div>
  )
}

const inputCls = 'w-full px-3 py-2 rounded-lg border border-slate-700 bg-slate-950 text-sm text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500/60 transition-colors'

function Toggle({ enabled, onChange, disabled }: { enabled: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!enabled)}
      disabled={disabled}
      className={`relative inline-flex w-10 h-5 rounded-full transition-colors flex-shrink-0 ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      } ${enabled ? 'bg-cyan-500' : 'bg-slate-700'}`}
      aria-pressed={enabled}
    >
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${enabled ? 'translate-x-5' : ''}`} />
    </button>
  )
}


// ── Page ─────────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const { data: remote, mutate } = useSWR<SettingsResponse>('/api/settings', fetcher)
  const { data: currentUser } = useSWR<{ role?: string } | null>('/api/auth/me', fetcher)
  const [tab, setTab] = useState<TabId>('general')

  const [form, setForm] = useState<AppSettings & { adminEmail: string; currentPort: string } | null>(null)
  const [clearSecrets, setClearSecrets] = useState<SecretField[]>([])
  const [saving, setSaving] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saved' | 'error'>('idle')

  // Notification test state
  const [testingChannel, setTestingChannel] = useState<string | null>(null)
  const [channelTestResults, setChannelTestResults] = useState<Record<string, { ok: boolean; msg: string }>>({})

  // Email test state
  const [showSmtpPw, setShowSmtpPw] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [testingEmail, setTestingEmail] = useState(false)
  const [emailTest, setEmailTest] = useState<{ ok: boolean; msg: string } | null>(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [backupMessage, setBackupMessage] = useState('')

  // Hydrate form from server on first load
  useEffect(() => {
    if (remote && !form) {
      setForm({ ...remote, slackWebhookUrl: '', teamsWebhookUrl: '', customWebhookUrl: '', smtpPassword: '' })
    }
  }, [remote, form])

  function set<K extends keyof (AppSettings & { adminEmail: string; currentPort: string })>(
    key: K, value: (AppSettings & { adminEmail: string; currentPort: string })[K]
  ) {
    setForm(prev => prev ? { ...prev, [key]: value } : prev)
    if (['slackWebhookUrl', 'teamsWebhookUrl', 'customWebhookUrl', 'smtpPassword'].includes(String(key))) {
      setClearSecrets(prev => prev.filter(field => field !== key))
    }
    setSaveState('idle')
  }

  function clearSecret(field: SecretField) {
    set(field, '')
    setClearSecrets(prev => prev.includes(field) ? prev : [...prev, field])
  }

  async function handleSave() {
    if (!form) return
    setSaving(true)
    setSaveState('idle')
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, clearSecrets }),
      })
      if (res.ok) {
        const saved: SettingsResponse = await res.json()
        mutate(saved, false)
        setForm({ ...form, slackWebhookUrl: '', teamsWebhookUrl: '', customWebhookUrl: '', smtpPassword: '' })
        setClearSecrets([])
        setSaveState('saved')
        setTimeout(() => setSaveState('idle'), 3000)
      } else {
        setSaveState('error')
      }
    } catch {
      setSaveState('error')
    } finally {
      setSaving(false)
    }
  }

  async function handleTestNotification(channel: 'slackWebhookUrl' | 'teamsWebhookUrl' | 'customWebhookUrl') {
    const url = String(form?.[channel] ?? '').trim()
    if (!url && (clearSecrets.includes(channel) || !remote?.secretsConfigured[channel])) {
      setChannelTestResults(prev => ({ ...prev, [channel]: { ok: false, msg: 'Enter webhook URL first' } }))
      return
    }

    setTestingChannel(channel)
    setChannelTestResults(prev => ({ ...prev, [channel]: { ok: true, msg: 'Sending...' } }))

    try {
      const res = await fetch('/api/settings/test-notification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(url ? { channel, url } : { channel }),
      })
      const data = await res.json().catch(() => ({} as { message?: string; error?: string }))

      if (res.ok) {
        setChannelTestResults(prev => ({ ...prev, [channel]: { ok: true, msg: data.message ?? 'Notification sent' } }))
      } else {
        setChannelTestResults(prev => ({ ...prev, [channel]: { ok: false, msg: data.message ?? data.error ?? 'Notification test failed' } }))
      }
    } catch (err) {
      setChannelTestResults(prev => ({ ...prev, [channel]: { ok: false, msg: err instanceof Error ? err.message : 'Notification test failed' } }))
    } finally {
      setTestingChannel(null)
    }
  }

  async function handleTestEmail() {
    if (!testTo.trim()) {
      setEmailTest({ ok: false, msg: 'Recipient email is required' })
      return
    }
    setTestingEmail(true)
    setEmailTest({ ok: true, msg: 'Sending...' })
    try {
      const res = await fetch('/api/settings/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testTo.trim() }),
      })
      const data = await res.json().catch(() => ({} as { message?: string }))
      setEmailTest({ ok: res.ok, msg: data.message ?? (res.ok ? 'Email sent' : 'Email test failed') })
    } catch (err) {
      setEmailTest({ ok: false, msg: err instanceof Error ? err.message : 'Email test failed' })
    } finally {
      setTestingEmail(false)
    }
  }

  async function handleRestoreBackup(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    setBackupMessage('')
    if (!window.confirm('Restore this backup? Current server, key, user, settings, log, and automation data will be replaced.')) {
      event.currentTarget.value = ''
      return
    }

    setBackupBusy(true)
    try {
      const backup = JSON.parse(await file.text())
      const response = await fetch('/api/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(backup),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? 'Backup restore failed')
      setBackupMessage('Restore complete. Sign in again to continue.')
      setTimeout(() => { window.location.href = '/login' }, 1200)
    } catch (error) {
      setBackupMessage(error instanceof Error ? error.message : 'Backup restore failed')
    } finally {
      setBackupBusy(false)
      event.currentTarget.value = ''
    }
  }

  const loading = !form

  return (
    <div className="space-y-6 max-w-3xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Settings</h2>
          <p className="text-sm text-slate-400 mt-0.5">Saved to <code className="font-mono text-xs text-cyan-400">data/settings.json</code></p>
        </div>
        {(tab === 'general' || tab === 'alerts') && <button
          onClick={handleSave}
          disabled={saving || loading}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-sm transition-all disabled:opacity-50 ${
            saveState === 'saved' ? 'bg-green-500 text-white' :
            saveState === 'error' ? 'bg-red-500 text-white' :
            'bg-cyan-500 hover:bg-cyan-400 text-white'
          }`}
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> :
           saveState === 'saved' ? <Check size={14} /> :
           saveState === 'error' ? <AlertCircle size={14} /> :
           <Save size={14} />}
          {saving ? 'Saving…' : saveState === 'saved' ? 'Saved!' : saveState === 'error' ? 'Save failed' : 'Save Changes'}
        </button>}
      </div>

      <div role="tablist" className="flex gap-1 bg-slate-900 border border-slate-800/60 rounded-2xl p-1 overflow-x-auto">
        {TABS.filter(item => item.id !== 'audit' || currentUser?.role === 'admin').map(item => {
          const Icon = item.icon
          return (
            <button key={item.id} role="tab" aria-selected={tab === item.id} onClick={() => setTab(item.id)} title={item.label}
              className={cn('flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors flex-shrink-0 border',
                tab === item.id ? 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30' : 'text-slate-400 hover:text-slate-200 border-transparent')}>
              <Icon size={13} /><span className="hidden sm:inline">{item.label}</span>
            </button>
          )
        })}
      </div>

      {loading && tab !== 'about' && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 size={13} className="animate-spin" /> Loading settings…
        </div>
      )}

      {tab === 'general' && <>
      {/* General */}
      <Section title="General" icon={Server}>
        <Field label="Gateway Port" sub="Port VynAI listens on for API requests">
          <div className="flex items-center gap-2">
            <input readOnly value={form?.currentPort ?? '3010'}
              className={`${inputCls} opacity-60 cursor-default`} />
            <p className="text-xs text-slate-500 whitespace-nowrap">Edit .env.local to change</p>
          </div>
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Default Ollama URL" sub="Auto-registers this server on first startup">
          <input className={inputCls} value={form?.defaultOllamaUrl ?? ''}
            onChange={e => set('defaultOllamaUrl', e.target.value)}
            placeholder="http://Ollama-Server-URL:11434" />
        </Field>

      </Section>
      </>}

      {tab === 'alerts' && <>
      {/* Alerts */}
      <Section title="Alerts & Thresholds" icon={Bell}>
        <Field label="GPU Temp Alert (°C)" sub="Warn when any GPU exceeds this temperature">
          <input className={inputCls} type="number" value={form?.gpuTempThreshold ?? ''}
            onChange={e => set('gpuTempThreshold', Number(e.target.value))} placeholder="85" />
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="VRAM Alert (%)" sub="Warn when loaded models exceed this % of VRAM">
          <input className={inputCls} type="number" value={form?.vramThreshold ?? ''}
            onChange={e => set('vramThreshold', Number(e.target.value))} placeholder="90" />
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Slack Webhook URL" sub="Send alert notifications to Slack">
          <div className="space-y-2">
            <input className={inputCls} value={form?.slackWebhookUrl ?? ''}
              onChange={e => set('slackWebhookUrl', e.target.value)}
              placeholder={remote?.secretsConfigured.slackWebhookUrl ? 'Saved; leave blank to keep current' : 'https://hooks.slack.com/services/...'} />
            {remote?.secretsConfigured.slackWebhookUrl && <button type="button" onClick={() => clearSecret('slackWebhookUrl')} className="text-xs text-slate-500 hover:text-red-400">Clear saved webhook</button>}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleTestNotification('slackWebhookUrl')}
                disabled={testingChannel === 'slackWebhookUrl' || clearSecrets.includes('slackWebhookUrl') || (!(form?.slackWebhookUrl ?? '').trim() && !remote?.secretsConfigured.slackWebhookUrl)}
                className={cn(
                  'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50 border',
                  channelTestResults.slackWebhookUrl?.ok
                    ? 'bg-green-500 text-white border-green-400/40'
                    : channelTestResults.slackWebhookUrl
                    ? 'bg-red-500/10 text-red-400 border-red-500/30'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border-slate-700'
                )}
              >
                {testingChannel === 'slackWebhookUrl' ? <Loader2 size={12} className="animate-spin" /> : channelTestResults.slackWebhookUrl?.ok ? <Check size={12} /> : channelTestResults.slackWebhookUrl ? <AlertCircle size={12} /> : <Bell size={12} />}
                {testingChannel === 'slackWebhookUrl' ? 'Sending…' : 'Test Webhook'}
              </button>
              {channelTestResults.slackWebhookUrl?.msg && (
                <span className={cn('text-xs', channelTestResults.slackWebhookUrl.ok ? 'text-green-400' : 'text-red-400')}>
                  {channelTestResults.slackWebhookUrl.msg}
                </span>
              )}
            </div>
          </div>
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Teams Webhook URL" sub="Send alert notifications to Microsoft Teams">
          <div className="space-y-2">
            <input className={inputCls} value={form?.teamsWebhookUrl ?? ''}
              onChange={e => set('teamsWebhookUrl', e.target.value)}
              placeholder={remote?.secretsConfigured.teamsWebhookUrl ? 'Saved; leave blank to keep current' : 'https://outlook.webhook.office.com/webhookb2/...'} />
            {remote?.secretsConfigured.teamsWebhookUrl && <button type="button" onClick={() => clearSecret('teamsWebhookUrl')} className="text-xs text-slate-500 hover:text-red-400">Clear saved webhook</button>}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleTestNotification('teamsWebhookUrl')}
                disabled={testingChannel === 'teamsWebhookUrl' || clearSecrets.includes('teamsWebhookUrl') || (!(form?.teamsWebhookUrl ?? '').trim() && !remote?.secretsConfigured.teamsWebhookUrl)}
                className={cn(
                  'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50 border',
                  channelTestResults.teamsWebhookUrl?.ok
                    ? 'bg-green-500 text-white border-green-400/40'
                    : channelTestResults.teamsWebhookUrl
                    ? 'bg-red-500/10 text-red-400 border-red-500/30'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border-slate-700'
                )}
              >
                {testingChannel === 'teamsWebhookUrl' ? <Loader2 size={12} className="animate-spin" /> : channelTestResults.teamsWebhookUrl?.ok ? <Check size={12} /> : channelTestResults.teamsWebhookUrl ? <AlertCircle size={12} /> : <Bell size={12} />}
                {testingChannel === 'teamsWebhookUrl' ? 'Sending…' : 'Test Webhook'}
              </button>
              {channelTestResults.teamsWebhookUrl?.msg && (
                <span className={cn('text-xs', channelTestResults.teamsWebhookUrl.ok ? 'text-green-400' : 'text-red-400')}>
                  {channelTestResults.teamsWebhookUrl.msg}
                </span>
              )}
            </div>
          </div>
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Custom Webhook URL" sub="Send JSON alerts to any webhook endpoint">
          <div className="space-y-2">
            <input className={inputCls} value={form?.customWebhookUrl ?? ''}
              onChange={e => set('customWebhookUrl', e.target.value)}
              placeholder={remote?.secretsConfigured.customWebhookUrl ? 'Saved; leave blank to keep current' : 'https://your-webhook-endpoint.com/alerts'} />
            {remote?.secretsConfigured.customWebhookUrl && <button type="button" onClick={() => clearSecret('customWebhookUrl')} className="text-xs text-slate-500 hover:text-red-400">Clear saved webhook</button>}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => handleTestNotification('customWebhookUrl')}
                disabled={testingChannel === 'customWebhookUrl' || clearSecrets.includes('customWebhookUrl') || (!(form?.customWebhookUrl ?? '').trim() && !remote?.secretsConfigured.customWebhookUrl)}
                className={cn(
                  'flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50 border',
                  channelTestResults.customWebhookUrl?.ok
                    ? 'bg-green-500 text-white border-green-400/40'
                    : channelTestResults.customWebhookUrl
                    ? 'bg-red-500/10 text-red-400 border-red-500/30'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700 border-slate-700'
                )}
              >
                {testingChannel === 'customWebhookUrl' ? <Loader2 size={12} className="animate-spin" /> : channelTestResults.customWebhookUrl?.ok ? <Check size={12} /> : channelTestResults.customWebhookUrl ? <AlertCircle size={12} /> : <Bell size={12} />}
                {testingChannel === 'customWebhookUrl' ? 'Sending…' : 'Test Webhook'}
              </button>
              {channelTestResults.customWebhookUrl?.msg && (
                <span className={cn('text-xs', channelTestResults.customWebhookUrl.ok ? 'text-green-400' : 'text-red-400')}>
                  {channelTestResults.customWebhookUrl.msg}
                </span>
              )}
            </div>
          </div>
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Email Alerts" sub="Optional SMTP channel for notification delivery">
          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={form?.alertEmailEnabled ?? false}
                onChange={e => set('alertEmailEnabled', e.target.checked)}
                className="rounded border-slate-600 bg-slate-900"
              />
              Enable email alerts
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input className={inputCls} value={form?.smtpHost ?? ''}
                onChange={e => set('smtpHost', e.target.value)} placeholder="SMTP host (e.g. smtp.gmail.com)" />
              <input className={inputCls} type="number" value={form?.smtpPort ?? 587}
                onChange={e => set('smtpPort', Number(e.target.value))} placeholder="SMTP port" />
              <input className={inputCls} value={form?.smtpUser ?? ''}
                onChange={e => set('smtpUser', e.target.value)} placeholder="SMTP username" />
              <div className="relative">
                <input className={cn(inputCls, 'pr-10')} type={showSmtpPw ? 'text' : 'password'} value={form?.smtpPassword ?? ''}
                  onChange={e => set('smtpPassword', e.target.value)} placeholder={remote?.secretsConfigured.smtpPassword ? 'Saved; leave blank to keep current' : 'SMTP password'} />
                <button type="button" onClick={() => setShowSmtpPw(v => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                  {showSmtpPw ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                {remote?.secretsConfigured.smtpPassword && <button type="button" onClick={() => clearSecret('smtpPassword')} className="mt-1 text-xs text-slate-500 hover:text-red-400">Clear saved password</button>}
              </div>
              <input className={inputCls} value={form?.smtpFrom ?? ''}
                onChange={e => set('smtpFrom', e.target.value)} placeholder="From address (e.g. VynAI <alerts@company.com>)" />
              <input className={inputCls} value={form?.alertRecipients ?? ''}
                onChange={e => set('alertRecipients', e.target.value)} placeholder="Recipients (comma-separated)" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <input className={inputCls} value={testTo} onChange={e => setTestTo(e.target.value)}
                placeholder="Send test email to..." />
              <button
                type="button"
                onClick={handleTestEmail}
                disabled={testingEmail || !testTo.trim()}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50 border bg-slate-800 text-slate-200 hover:bg-slate-700 border-slate-700"
              >
                {testingEmail ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
                {testingEmail ? 'Sending…' : 'Test Email'}
              </button>
              {emailTest?.msg && (
                <span className={cn('text-xs', emailTest.ok ? 'text-green-400' : 'text-red-400')}>
                  {emailTest.msg}
                </span>
              )}
            </div>
          </div>
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Alert on server down">
          <Toggle enabled={form?.alertOnServerDown ?? true} onChange={v => set('alertOnServerDown', v)} />
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Alert on rate limit hit">
          <div className="flex items-center gap-3">
            <Toggle enabled={form?.alertOnRateLimit ?? true} onChange={v => set('alertOnRateLimit', v)} />
            <span className="text-xs text-slate-500">Delivered to any configured channel (Slack, Teams, Webhook, Email)</span>
          </div>
        </Field>
      </Section>
      </>}

      {tab === 'general' && <>
      {/* Gateway rate limits */}
      <Section title="Gateway Rate Limits" icon={Shield}>
        <Field label="Global RPM limit" sub="Requests per minute across all API keys (0 = off)">
          <input className={inputCls} type="number" value={form?.globalRpm ?? ''}
            onChange={e => set('globalRpm', Number(e.target.value))} placeholder="1000" />
        </Field>
        <div className="border-t border-slate-800/60" />
        <Field label="Global TPM limit" sub="Tokens per minute — blank = unlimited">
          <input className={inputCls} type="number"
            value={form?.globalTpm ?? ''}
            onChange={e => set('globalTpm', e.target.value === '' ? null : Number(e.target.value))}
            placeholder="Unlimited" />
        </Field>
      </Section>

      {/* Data retention */}
      <Section title="Data Retention" icon={Database}>
        <Field label="Request log retention (days)" sub="0 = no age-based pruning; storage remains capped at 10,000 entries">
          <input className={inputCls} type="number" value={form?.logRetentionDays ?? ''}
            onChange={e => set('logRetentionDays', Number(e.target.value))} placeholder="30" />
        </Field>
        <div className="border-t border-slate-800/60" />
        <div className="flex items-start gap-3 pt-1">
          <Info size={14} className="text-slate-500 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-slate-500 leading-relaxed">
            Settings are stored in <code className="font-mono text-slate-400">data/settings.json</code>.
            API keys are in <code className="font-mono text-slate-400">data/keys.json</code>.
            Server registry is in <code className="font-mono text-slate-400">data/servers.json</code>.
            None of these are committed to git by default.
          </p>
        </div>
      </Section>
      </>}

      {tab === 'alerts' && <Section title="Notification Delivery" icon={Bell} badge={remote?.notificationDelivery.pending ? `${remote.notificationDelivery.pending} pending` : 'All delivered'}>
        {remote?.notificationDelivery.pending ? (
          <div className="space-y-1 text-xs text-amber-300">
            <p>{remote.notificationDelivery.retrying} delivery{remote.notificationDelivery.retrying === 1 ? '' : 'ies'} retrying.</p>
            {remote.notificationDelivery.oldestPendingAt && <p className="text-slate-400">Oldest pending: {new Date(remote.notificationDelivery.oldestPendingAt).toLocaleString()}</p>}
            {remote.notificationDelivery.lastError && <p className="break-words text-red-400">Latest error: {remote.notificationDelivery.lastError}</p>}
          </div>
        ) : <p className="text-xs text-green-400">No queued notification deliveries.</p>}
      </Section>}

      {tab === 'data' && <>
      <Section title="Data Backup" icon={Database}>
        <p className="text-xs leading-relaxed text-amber-300/80">
          Backups contain API keys, SSH credentials, password hashes, settings, logs, and automation history. Store exports securely.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a href="/api/backup" download
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800">
            Download backup
          </a>
          <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-400 ${backupBusy ? 'pointer-events-none opacity-50' : ''}`}>
            {backupBusy && <Loader2 size={12} className="animate-spin" />}
            Restore backup
            <input type="file" accept="application/json,.json" onChange={handleRestoreBackup} className="sr-only" disabled={backupBusy} />
          </label>
          {backupMessage && <span role="status" className="text-xs text-slate-300">{backupMessage}</span>}
        </div>
      </Section>

      {/* Server setup guide link */}
      <Link href="/setup" className="rounded-xl border border-slate-800 bg-slate-900/40 hover:bg-slate-900/70 hover:border-slate-700 transition-all p-5 flex items-center justify-between gap-4 group">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-cyan-500/10">
            <BookOpen size={16} className="text-cyan-400" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">Ollama Server Setup Guide</p>
            <p className="text-xs text-slate-400 mt-0.5">Install, configure network access, and register a new server</p>
          </div>
        </div>
        <span className="text-slate-500 group-hover:text-slate-300 text-xs flex-shrink-0">View guide →</span>
      </Link>
      </>}

      {tab === 'about' && <>
      <AboutPanel />
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <p className="text-sm font-bold text-white">VynAI</p>
            <p className="text-xs text-slate-500 mt-0.5">Ollama Fleet Management Dashboard</p>
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-slate-500">
            <span>MIT License</span>
            <a href="https://github.com/vynops/VynAI" target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline">GitHub →</a>
          </div>
        </div>
      </div>
      </>}

      {tab === 'audit' && currentUser?.role === 'admin' && <AuditLogPanel />}
    </div>
  )
}

