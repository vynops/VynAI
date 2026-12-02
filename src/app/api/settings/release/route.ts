import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { checkRelease, type ReleaseCheck } from '@/lib/release-check'
import { installedRelease } from '@/lib/release-install'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const CACHE_MS = 60_000
let cached: { commit: string; at: number; update: ReleaseCheck } | null = null

export async function GET(req: NextRequest) {
  if (!await getSessionUser(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const installed = installedRelease()
  const key = installed.commit ?? ''
  const refresh = req.nextUrl.searchParams.get('refresh') === '1'
  if (!refresh && cached && cached.commit === key && Date.now() - cached.at < CACHE_MS) {
    return NextResponse.json({ installed, update: cached.update, checkedAt: new Date(cached.at).toISOString() }, { headers: { 'Cache-Control': 'no-store' } })
  }
  let update: ReleaseCheck
  try {
    update = await checkRelease(installed.commit)
  } catch (error) {
    console.error('[release-check]', error)
    update = { status: 'failed', message: 'Unable to check GitHub for a release.' }
  }
  const at = Date.now()
  if (update.status !== 'failed') cached = { commit: key, at, update }
  return NextResponse.json({ installed, update, checkedAt: new Date(at).toISOString() }, { headers: { 'Cache-Control': 'no-store' } })
}
