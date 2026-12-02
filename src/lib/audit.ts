import path from 'path'
import type { NextRequest } from 'next/server'
import auditStore from '@/lib/audit-store.cjs'

// Append-only audit trail for privileged operations (update verify/approve, super-admin designation).
// Newest first, capped. scripts/designate-super-admin.mjs uses the same file, lock and entry shape.
export interface AuditEntry {
  id: string
  ts: string
  actor: string
  action: string
  detail: string
  ip: string
  outcome: 'requested' | 'succeeded' | 'failed'
}

const dataDir = () => path.join(process.cwd(), 'data')

export function readAudit(limit = 100): AuditEntry[] {
  return auditStore.readAuditFile(path.join(dataDir(), 'audit-log.json'), limit)
}

/** Never throws: audit failures are logged but must not break the request. */
export function writeAudit(entry: Omit<AuditEntry, 'id' | 'ts'>): void {
  try {
    auditStore.writeAuditFile(path.join(dataDir(), 'audit-log.json'), entry)
  } catch (error) {
    console.error('[audit] write failed:', error)
  }
}

export function getClientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown'
}
