import { Router } from 'express'
import { verifyAuth } from '../../middleware/auth.js'
import { requireOrgAccess } from '../../middleware/orgAccess.js'
import { loadOrgPermissions } from '../../middleware/modulePermission.js'
import {
  buildRecordPdf,
  buildWorkOrderChecklistAnnexurePdf,
  sendRecordPdf,
} from '../../lib/recordPdf.js'

const router = Router()

router.use(verifyAuth, requireOrgAccess, loadOrgPermissions)

router.get('/:module/:id/checklist/pdf', async (req, res) => {
  try {
    if (req.params.module !== 'work_order') {
      return res.status(404).json({ error: 'Checklist annexure is only available for work orders.' })
    }
    const document = await buildWorkOrderChecklistAnnexurePdf(req.userProfile.org_id, req.params.id)
    sendRecordPdf(res, document)
  } catch (err) {
    if (res.headersSent) return
    res.status(err.status || 500).json({ error: err.message || 'Could not build checklist annexure PDF' })
  }
})

router.get('/:module/:id/pdf', async (req, res) => {
  try {
    const document = await buildRecordPdf(req.userProfile.org_id, req.params.module, req.params.id)
    sendRecordPdf(res, document)
  } catch (err) {
    if (res.headersSent) return
    res.status(err.status || 500).json({ error: err.message || 'Could not build PDF' })
  }
})

export default router
