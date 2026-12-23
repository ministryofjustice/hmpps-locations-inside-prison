import 'express-async-errors'
import express from 'express'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import { AuditService } from '@ministryofjustice/hmpps-audit-client'
import { appWithAllRoutes, user } from './testutils/appSetup'
import LocationsService from '../services/locationsService'
import ManageUsersService from '../services/manageUsersService'
import AnalyticsService from '../services/analyticsService'
import LocationFactory from '../testutils/factories/location'
import LocationResidentialSummaryFactory from '../testutils/factories/locationResidentialSummary'

jest.mock('@ministryofjustice/hmpps-audit-client')
jest.mock('../services/locationsService')
jest.mock('../services/manageUsersService')
jest.mock('../services/analyticsService')

describe('location prison mismatch', () => {
  const locationsService = new LocationsService(null) as jest.Mocked<LocationsService>
  const manageUsersService = new ManageUsersService(null) as jest.Mocked<ManageUsersService>
  const analyticsService = new AnalyticsService(null) as jest.Mocked<AnalyticsService>
  const auditService = new AuditService(null) as jest.Mocked<AuditService>
  const locationId = '7e570000-0000-1000-8001-000000000001'
  const caseloads = [
    { id: 'TST', name: 'Test' },
    { id: 'MDI', name: 'Moorland' },
  ]
  const app = () =>
    express()
      .use(cookieParser())
      .use(
        appWithAllRoutes({
          services: { auditService, locationsService, manageUsersService, analyticsService },
          userSupplier: () => ({ ...user, caseloads, userRoles: ['MANAGE_RES_LOCATIONS_OP_CAP'] }),
        }),
      )

  beforeEach(() => {
    manageUsersService.getCaseloads.mockResolvedValue(caseloads)
    locationsService.getPrisonConfiguration.mockResolvedValue({
      prisonId: 'TST',
      resiLocationServiceActive: 'ACTIVE',
      nonResiServiceActive: 'INACTIVE',
      includeSegregationInRollCount: 'INACTIVE',
      certificationApprovalRequired: 'ACTIVE',
    })
    locationsService.getLocation.mockResolvedValue(LocationFactory.build({ id: locationId, prisonId: 'MDI' }))
    const summary = LocationResidentialSummaryFactory.build()
    summary.parentLocation.prisonId = 'MDI'
    locationsService.getResidentialSummary.mockResolvedValue(summary)
    locationsService.getLocationType.mockResolvedValue('Wing')
    locationsService.getAccommodationType.mockResolvedValue('Normal accommodation')
    locationsService.getConvertedCellType.mockResolvedValue('Office')
    locationsService.getSpecialistCellType.mockResolvedValue('Specialist')
    locationsService.getUsedForType.mockResolvedValue('Used for')
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  it('rejects a mismatched local name POST without calling the update API', async () => {
    locationsService.getLocation.mockResolvedValue(
      LocationFactory.build({ id: locationId, prisonId: 'TST', localName: 'Old name', locationType: 'WING' }),
    )
    const agent = request.agent(app())
    await agent.get(`/TST/${locationId}/change-local-name`).expect(302)
    await agent.get(`/TST/${locationId}/change-local-name/details`).expect(200)
    locationsService.getLocation.mockResolvedValue(LocationFactory.build({ id: locationId, prisonId: 'MDI' }))

    await agent
      .post(`/TST/${locationId}/change-local-name/details`)
      .type('form')
      .send({ localName: 'New name' })
      .expect(404)

    expect(locationsService.getLocation).toHaveBeenCalledWith(undefined, locationId, undefined, undefined)
    expect(locationsService.getLocationByLocalName).not.toHaveBeenCalled()
    expect(locationsService.updateLocalName).not.toHaveBeenCalled()
  })

  it.each(['/history', '/view', '/change-door-number/details'])('rejects a mismatched GET to %s', async path => {
    await request(app()).get(`/TST/${locationId}${path}`).expect(404)
  })

  it('rejects a mismatched POST to a residential summary journey', async () => {
    await request(app())
      .post(`/TST/${locationId}/change-door-number/details`)
      .type('form')
      .send({ doorNumber: 'New mark' })
      .expect(404)

    expect(locationsService.patchLocation).not.toHaveBeenCalled()
  })

  it('allows a matching local name journey to update the location', async () => {
    locationsService.getLocation.mockResolvedValue(
      LocationFactory.build({ id: locationId, prisonId: 'TST', localName: 'Old name', locationType: 'WING' }),
    )
    const agent = request.agent(app())

    await agent.get(`/TST/${locationId}/change-local-name`).expect(302)
    await agent.get(`/TST/${locationId}/change-local-name/details`).expect(200)
    await agent
      .post(`/TST/${locationId}/change-local-name/details`)
      .type('form')
      .send({ localName: 'New name' })
      .expect(302)

    expect(locationsService.updateLocalName).toHaveBeenCalledWith(undefined, locationId, 'New name', user.username)
  })
})
