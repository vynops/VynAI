const path = require('node:path')
const { writeAuditFile } = require('../src/lib/audit-store.cjs')

const OUTCOMES = {
  completed: { outcome: 'succeeded', label: 'completed successfully' },
  'rolled-back': { outcome: 'failed', label: 'failed and was rolled back' },
  failed: { outcome: 'failed', label: 'failed before the application was changed' },
  'manual-recovery-required': { outcome: 'failed', label: 'requires manual recovery' },
  'recovered-manually': { outcome: 'succeeded', label: 'was recovered manually' },
}

function recordUpdateOutcome(root, job, phase) {
  const result = OUTCOMES[phase]
  if (!result) return
  try {
    writeAuditFile(path.join(root, 'data', 'audit-log.json'), {
      actor: typeof job.approvedBy === 'string' ? job.approvedBy : 'system',
      action: 'update.result',
      detail: `Update ${job.id} for ${job.tag} ${result.label}.`,
      ip: 'local',
      outcome: result.outcome,
    })
  } catch (error) {
    console.error('[update-worker] Unable to record final audit event:', error)
  }
}

module.exports = { recordUpdateOutcome }
