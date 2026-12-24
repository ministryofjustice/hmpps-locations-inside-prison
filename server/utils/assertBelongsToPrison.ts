import { NotFound } from 'http-errors'

export default function assertBelongsToPrison(
  record: { prisonId: string },
  prisonId: string,
  recordName = 'Location',
): void {
  if (record.prisonId !== prisonId) {
    throw new NotFound(`${recordName} does not belong to this prison`)
  }
}
