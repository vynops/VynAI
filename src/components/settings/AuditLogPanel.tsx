'use client'

import useSWR from 'swr'
import { AlertTriangle, CheckCircle, Clock3, RefreshCw, XCircle } from 'lucide-react'

type AuditEntry = {
  id: string
  ts: string
  actor: string
  action: string
  detail: string
  outcome: 'requested' | 'succeeded' | 'failed'
}

const fetcher = async (url: string) => {
  const response = await fetch(url, { cache: 'no-store' })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`)
  if (!Array.isArray(body.entries)) throw new Error('Invalid audit log response')
  return body as { entries: AuditEntry[] }
}

export default function AuditLogPanel() {
  const { data, error, isLoading, mutate } = useSWR('/api/settings/audit?limit=100', fetcher, { revalidateOnFocus: false })
  const entries = data?.entries ?? []

  return (
    <section className="rounded-xl bg-slate-900 border border-slate-800 overflow-hidden">
      <header className="p-5 flex items-center justify-between gap-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2"><Clock3 size={15} className="text-cyan-400" /> Audit Log</h3>
          <p className="text-xs text-slate-500 mt-1">Privileged actions and update outcomes (last 100 entries)</p>
        </div>
        <button type="button" onClick={() => void mutate()} disabled={isLoading} aria-label="Refresh audit log"
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50">
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
        </button>
      </header>

      {error ? (
        <div role="alert" className="p-5 flex items-center gap-2 text-sm text-red-300"><AlertTriangle size={16} /> Audit log unavailable: {error.message}</div>
      ) : isLoading ? (
        <p className="p-5 text-sm text-slate-400">Loading audit log…</p>
      ) : entries.length === 0 ? (
        <p className="p-5 text-sm text-slate-400">No audit entries recorded yet.</p>
      ) : (
        <div className="overflow-x-auto overflow-y-scroll max-h-[min(60vh,32rem)] overscroll-contain [scrollbar-width:auto] [scrollbar-color:#475569_#0f172a] [scrollbar-gutter:stable]" tabIndex={0} aria-label="Audit log entries">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 text-slate-500 bg-slate-950 shadow-[0_1px_0_0_rgb(30_41_59)]">
              <tr>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Who</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Details</th>
                <th className="px-4 py-3 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {entries.map(entry => (
                <tr key={entry.id} className="text-slate-300 align-top">
                  <td className="px-4 py-3 whitespace-nowrap">{new Date(entry.ts).toLocaleString()}</td>
                  <td className="px-4 py-3 break-all">{entry.actor}</td>
                  <td className="px-4 py-3 font-mono whitespace-nowrap">{entry.action}</td>
                  <td className="px-4 py-3 min-w-48 break-words">{entry.detail}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {entry.outcome === 'succeeded'
                      ? <span className="inline-flex items-center gap-1 text-emerald-400"><CheckCircle size={13} /> Success</span>
                      : entry.outcome === 'requested'
                        ? <span className="inline-flex items-center gap-1 text-amber-300"><Clock3 size={13} /> Requested</span>
                        : <span className="inline-flex items-center gap-1 text-red-400"><XCircle size={13} /> Failed</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
