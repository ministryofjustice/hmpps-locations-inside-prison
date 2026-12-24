import { NextFunction, Request, Response } from 'express'
import FormWizard from 'hmpo-form-wizard'
import assertBelongsToPrison from '../utils/assertBelongsToPrison'

export default async function populateApprovalRequest(
  req: Request | FormWizard.Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { locationsService } = req.services
  const { systemToken } = req.session
  const approvalRequest = await locationsService.getCertificateApprovalRequest(
    systemToken,
    req.params.approvalRequestId as string,
  )

  assertBelongsToPrison(approvalRequest, res.locals.prisonId, 'Change request')
  res.locals.approvalRequest = approvalRequest

  return next()
}
