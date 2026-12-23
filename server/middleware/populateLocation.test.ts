import { Request, Response } from 'express'
import { DeepPartial } from 'fishery'
import { NotFound } from 'http-errors'
import populateLocation from './populateLocation'
import LocationFactory from '../testutils/factories/location'
import buildDecoratedLocation from '../testutils/buildDecoratedLocation'

describe('populateLocation', () => {
  const location = LocationFactory.build({ id: 'location-id', prisonId: 'TST' })
  let req: DeepPartial<Request>
  let res: DeepPartial<Response>
  let next: jest.Mock

  beforeEach(() => {
    req = {
      params: { locationId: location.id },
      session: { systemToken: 'token' },
      services: { locationsService: { getLocation: jest.fn().mockResolvedValue(location) } },
    }
    res = { locals: { prisonId: 'TST' } }
    next = jest.fn()
  })

  it('populates a location belonging to the requested prison', async () => {
    await populateLocation()(req as Request, res as Response, next)

    expect(res.locals.location).toEqual(location)
    expect(next).toHaveBeenCalledWith()
  })

  it('passes a 404 to next for a location from another prison', async () => {
    res.locals.prisonId = 'MDI'

    await populateLocation()(req as Request, res as Response, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith(expect.any(NotFound))
    expect(next.mock.calls[0][0]).toMatchObject({ status: 404, message: 'Location does not belong to this prison' })
    expect(res.locals.location).toBeUndefined()
  })

  it.each(['location', 'decoratedLocation'] as const)('checks an existing %s rather than trusting it', async key => {
    if (key === 'location') {
      res.locals.location = location
    } else {
      res.locals.decoratedLocation = buildDecoratedLocation(location)
    }
    res.locals.prisonId = 'MDI'

    await populateLocation()(req as Request, res as Response, next)

    expect(req.services.locationsService.getLocation).not.toHaveBeenCalled()
    expect(next).toHaveBeenCalledWith(expect.any(NotFound))
  })

  it('checks a separately loaded cell', async () => {
    res.locals.prisonId = 'MDI'

    await populateLocation({ id: location.id, localName: 'cell' })(req as Request, res as Response, next)

    expect(next).toHaveBeenCalledWith(expect.any(NotFound))
    expect(res.locals.cell).toBeUndefined()
  })

  it('rejects when called without next', async () => {
    res.locals.prisonId = 'MDI'

    await expect(populateLocation()(req as Request, res as Response)).rejects.toThrow(NotFound)
    expect(res.locals.location).toBeUndefined()
  })
})
