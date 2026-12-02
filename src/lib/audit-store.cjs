const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const MAX_ENTRIES = 1000

function readAuditFile(file, limit = 100) {
  let entries
  try {
    entries = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw new Error('Unable to read audit log', { cause: error })
  }
  if (!Array.isArray(entries)) throw new Error('Unable to read audit log: expected an array')
  return entries.slice(0, limit)
}

function withLock(lockFile, fn) {
  let lock
  for (let attempt = 0; lock === undefined; attempt++) {
    try {
      lock = fs.openSync(lockFile, 'wx', 0o600)
    } catch (error) {
      let stale = false
      try { stale = Date.now() - fs.statSync(lockFile).mtimeMs > 30_000 } catch {}
      if (stale) {
        try { fs.unlinkSync(lockFile) } catch {}
        continue
      }
      if (error.code !== 'EEXIST' || attempt >= 50) throw error
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
    }
  }
  try {
    return fn()
  } finally {
    fs.closeSync(lock)
    fs.unlinkSync(lockFile)
  }
}

function writeJsonAtomically(file, value) {
  const directory = path.dirname(file)
  const suffix = `${process.pid}-${randomUUID()}`
  const temporary = `${file}.${suffix}.tmp`
  const backupTemporary = `${file}.bak.${suffix}.tmp`
  try {
    const descriptor = fs.openSync(temporary, 'wx', 0o600)
    try {
      fs.writeFileSync(descriptor, JSON.stringify(value, null, 2), 'utf8')
      fs.fsyncSync(descriptor)
    } finally {
      fs.closeSync(descriptor)
    }
    if (fs.existsSync(file)) {
      fs.copyFileSync(file, backupTemporary)
      fs.chmodSync(backupTemporary, 0o600)
      fs.renameSync(backupTemporary, `${file}.bak`)
    }
    fs.renameSync(temporary, file)
    fs.chmodSync(file, 0o600)
    try {
      const directoryDescriptor = fs.openSync(directory, 'r')
      try { fs.fsyncSync(directoryDescriptor) } finally { fs.closeSync(directoryDescriptor) }
    } catch {}
  } catch (error) {
    for (const temporaryFile of [temporary, backupTemporary]) {
      try { fs.unlinkSync(temporaryFile) } catch {}
    }
    throw error
  }
}

function writeAuditFile(file, entry) {
  const directory = path.dirname(file)
  fs.mkdirSync(directory, { recursive: true })
  return withLock(path.join(directory, 'audit.lock'), () => {
    const entries = readAuditFile(file, MAX_ENTRIES)
    const saved = { id: randomUUID(), ts: new Date().toISOString(), ...entry }
    writeJsonAtomically(file, [saved, ...entries].slice(0, MAX_ENTRIES))
    return saved
  })
}

module.exports = { readAuditFile, writeAuditFile }
