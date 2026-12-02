import { NextRequest, NextResponse } from 'next/server'
import { getClientIp, writeAudit } from '@/lib/audit'
import { isSameOriginRequest, requireSuperAdmin } from '@/lib/auth'
import { errorMessage, parseReleaseIdentity, readInstalledManifest, recordVerification } from '@/lib/release-install'
import { prepareUpdate } from '@/lib/update-files.js'
import { readStatus } from '@/lib/update-job.js'
import { loadLatestRelease } from '@/lib/update-source.js'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Read-only verification: downloads and checks the release against local files without changing them.
export async function POST(req: NextRequest) {
  const session = await requireSuperAdmin(req)
  if (session instanceof NextResponse) return session
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 })
  const identity = parseReleaseIdentity(await req.json().catch(() => null))
  if (!identity) return NextResponse.json({ error: 'Invalid release identity.' }, { status: 400 })
  if (process.env.VYNAI_BUILD_SOURCE !== 'manifest' || !process.env.VYNAI_BUILD_COMMIT) {
    return NextResponse.json({ error: 'A trusted release-manifest baseline is required before verifying an installation.' }, { status: 409 })
  }

  const root = process.cwd()
  try {
    if (readStatus(root)?.locked) {
      return NextResponse.json({ error: 'An update is in progress or requires manual recovery.' }, { status: 409 })
    }
    const base = readInstalledManifest(root)
    const release = await loadLatestRelease(base.commit, identity.tag, identity.commit)
    const plan = await prepareUpdate(root, base, release.manifest, release.body, release.download)
    const files = plan.changes.map((change: { name: string; before: object | null; after: object | null }) => ({
      name: change.name,
      action: !change.before ? 'add' : !change.after ? 'remove' : 'replace',
    }))
    recordVerification(root, { ...identity, baseCommit: base.commit, by: session.id })
    writeAudit({ actor: session.email, action: 'update.verify', detail: `Verified release ${identity.tag} (${identity.commit.slice(0, 12)}): ${files.length} file(s) would change`, ip: getClientIp(req), outcome: 'succeeded' })
    return NextResponse.json({ ...identity, baseCommit: base.commit, files }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[release-preview]', error)
    const message = errorMessage(error)
    writeAudit({ actor: session.email, action: 'update.verify', detail: `Verification of release ${identity.tag} failed: ${message}`, ip: getClientIp(req), outcome: 'failed' })
    return NextResponse.json({ error: `Verification failed; no files were changed. ${message}` }, { status: 409 })
  }
}
