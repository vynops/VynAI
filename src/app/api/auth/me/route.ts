import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { isSuperAdmin } from '@/lib/user-store'

export async function GET(req: NextRequest) {
  const user = await getSessionUser(req)
  if (!user) return NextResponse.json(null, { status: 401 })
  return NextResponse.json({ id: user.id, email: user.email, name: user.name, role: user.role, superAdmin: isSuperAdmin(user) })
}
