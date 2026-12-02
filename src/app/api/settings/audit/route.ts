import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { readAudit } from '@/lib/audit'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req)
  if (denied) return denied

  const requestedLimit = Number(new URL(req.url).searchParams.get('limit') ?? 100)
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.floor(requestedLimit), 1), 100) : 100
  try {
    return NextResponse.json({ entries: readAudit(limit) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[audit] Unable to load audit log', error)
    return NextResponse.json({ error: 'Audit log is unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
