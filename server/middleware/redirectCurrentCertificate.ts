// server/middleware/redirectCurrentCertificate.ts
import { NextFunction, Request, Response } from 'express'
import paths from '../utils/paths'
import assertBelongsToPrison from '../utils/assertBelongsToPrison'

export default async function redirectCurrentCertificate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const { certificateId } = req.params
  const { systemToken } = req.session
  const { locationsService } = req.services

  const certificate = await locationsService.getCellCertificate(systemToken, certificateId as string)

  assertBelongsToPrison(certificate, res.locals.prisonId, 'Cell certificate')

  if (certificate.current) {
    res.redirect(paths.cellCertificate.view(certificate.prisonId))
    return
  }

  next()
}
