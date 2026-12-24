import { NextFunction, Request, Response } from 'express'
import FormWizard from 'hmpo-form-wizard'
import paths from '../utils/paths'

/** Mount after `populateApprovalRequest`, which loads the request and checks it belongs to the prison */
export default async function redirectNonPendingRequest(
  _req: Request | FormWizard.Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { approvalRequest } = res.locals

  if (approvalRequest.status !== 'PENDING') {
    return res.redirect(paths.cellCertificate.changeRequest.view(approvalRequest.prisonId, approvalRequest.id))
  }

  return next()
}
