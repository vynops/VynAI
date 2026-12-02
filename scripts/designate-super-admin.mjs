// Designates one existing, active admin as the super-admin allowed to approve updates.
//   node scripts/designate-super-admin.mjs <admin-email>
// Run from the application directory as the application user. It never creates
// accounts or promotes non-admins, and refuses if a different super-admin exists.
import { randomUUID } from 'node:crypto'
import { closeSync, copyFileSync, existsSync, openSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const email = (process.argv[2] || '').trim().toLowerCase()
if (!email) {
  console.error('Usage: node scripts/designate-super-admin.mjs <admin-email>')
  process.exit(1)
}
const data = path.join(process.cwd(), 'data')
const file = path.join(data, 'users.json')
const store = JSON.parse(readFileSync(file, 'utf8'))
const users = store?.users
if (!Array.isArray(users)) throw new Error('Invalid user store')
const target = users.find(user => typeof user?.email === 'string' && user.email.toLowerCase() === email)
if (!target || target.role !== 'admin' || target.active === false) {
  console.error('No active admin account with that email exists.')
  process.exit(1)
}
const existing = users.find(user => user.superAdmin === true && user !== target)
if (existing) {
  console.error(`A different super-admin is already designated (${existing.email}). Remove that designation first.`)
  process.exit(1)
}
if (target.superAdmin === true) {
  console.log(`${target.email} is already the super-admin.`)
  process.exit(0)
}

// Same lock file and entry format as src/lib/audit.ts (writeAuditSync).
const lockFile = path.join(data, 'audit.lock')
let lock
for (let attempt = 0; !lock; attempt++) {
  try {
    lock = openSync(lockFile, 'wx', 0o600)
  } catch (error) {
    if (error.code !== 'EEXIST' || attempt >= 50) throw new Error('Unable to lock the audit log; retry shortly.', { cause: error })
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
  }
}
try {
  writeFileSync(lock, JSON.stringify({ createdAt: Date.now() }))
  const auditFile = path.join(data, 'audit-log.json')
  const log = existsSync(auditFile) ? JSON.parse(readFileSync(auditFile, 'utf8')) : []
  if (!Array.isArray(log)) throw new Error('Invalid audit log')

  target.superAdmin = true
  // Keep the same .bak convention as src/lib/json-storage.ts.
  copyFileSync(file, `${file}.bak`)
  const temporary = `${file}.${randomUUID()}.tmp`
  writeFileSync(temporary, JSON.stringify({ ...store, users }, null, 2), { encoding: 'utf8', mode: statSync(file).mode & 0o777, flag: 'wx' })
  renameSync(temporary, file)

  const actor = (process.env.VYNAI_AUDIT_ACTOR || process.env.SUDO_USER || process.env.USER || process.env.USERNAME || 'system').slice(0, 254)
  log.unshift({ id: randomUUID(), ts: new Date().toISOString(), actor, action: 'user.super_admin.designate', detail: `Designated ${target.email} as super-admin (server command)`, ip: 'local', outcome: 'succeeded' })
  const auditTemporary = `${auditFile}.${randomUUID()}.tmp`
  writeFileSync(auditTemporary, JSON.stringify(log.slice(0, 1000), null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' })
  renameSync(auditTemporary, auditFile)
} finally {
  closeSync(lock)
  unlinkSync(lockFile)
}
console.log(`${target.email} is now the super-admin.`)
