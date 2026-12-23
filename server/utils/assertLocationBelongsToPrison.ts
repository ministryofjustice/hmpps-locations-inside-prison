import { NotFound } from 'http-errors'

export default function assertLocationBelongsToPrison(location: { prisonId: string }, prisonId: string): void {
  if (location.prisonId !== prisonId) {
    throw new NotFound('Location does not belong to this prison')
  }
}
