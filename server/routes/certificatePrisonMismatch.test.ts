import 'express-async-errors'
import express from 'express'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import { AuditService } from '@ministryofjustice/hmpps-audit-client'
import { appWithAllRoutes, user } from './testutils/appSetup'
import LocationsService from '../services/locationsService'
import ManageUsersService from '../services/manageUsersService'
import NotificationService from '../services/notificationService'
import AnalyticsService from '../services/analyticsService'
import CertificationApprovalRequestFactory from '../testutils/factories/certificationApprovalRequest'
import CellCertificateFactory from '../testutils/factories/cellCertificate'
import PrisonResidentialSummaryFactory from '../testutils/factories/prisonResidentialSummary'
import LocationFactory from '../testutils/factories/location'
import { getAllCertUserEmails, sendNotification } from '../utils/notificationHelpers'

jest.mock('@ministryofjustice/hmpps-audit-client')
jest.mock('../services/locationsService')
jest.mock('../services/manageUsersService')
jest.mock('../services/notificationService')
jest.mock('../services/analyticsService')
jest.mock('../utils/notificationHelpers')

describe('certificate prison mismatch', () => {
  const locationsService = new LocationsService(null) as jest.Mocked<LocationsService>
  const manageUsersService = new ManageUsersService(null) as jest.Mocked<ManageUsersService>
  const notifyService = new NotificationService(null) as jest.Mocked<NotificationService>
  const analyticsService = new AnalyticsService(null) as jest.Mocked<AnalyticsService>
  const auditService = new AuditService(null) as jest.Mocked<AuditService>
  const caseloads = [
    { id: 'TST', name: 'Test' },
    { id: 'MDI', name: 'Moorland' },
  ]
  const requestUrl = '/TST/cell-certificate/change-requests/id1'
  const certificateUrl = '/TST/cell-certificate/cellCertificateId1'

  const agent = () =>
    request.agent(
      express()
        .use(cookieParser())
        .use(
          appWithAllRoutes({
            services: { auditService, locationsService, manageUsersService, notifyService, analyticsService },
            userSupplier: () => ({
              ...user,
              caseloads,
              userRoles: ['MANAGE_RES_LOCATIONS_OP_CAP', 'RESI__CERT_REVIEWER'],
            }),
          }),
        ),
    )

  const stubRequest = (prisonId: string, status: 'PENDING' | 'APPROVED' = 'PENDING') =>
    locationsService.getCertificateApprovalRequest.mockResolvedValue(
      CertificationApprovalRequestFactory.build({
        prisonId,
        status,
        approvalType: 'SIGNED_OP_CAP',
        locationId: undefined,
        locationKey: undefined,
        locations: undefined,
      }),
    )

  beforeEach(() => {
    manageUsersService.getCaseloads.mockResolvedValue(caseloads)
    manageUsersService.getUser.mockResolvedValue({ name: 'Test User', username: 'TEST_USER' } as never)
    locationsService.getPrisonConfiguration.mockResolvedValue({
      prisonId: 'TST',
      resiLocationServiceActive: 'ACTIVE',
      nonResiServiceActive: 'INACTIVE',
      includeSegregationInRollCount: 'INACTIVE',
      certificationApprovalRequired: 'ACTIVE',
    })
    locationsService.getResidentialSummary.mockResolvedValue(PrisonResidentialSummaryFactory.build())
    locationsService.getLocation.mockResolvedValue(LocationFactory.build())
    locationsService.getAccommodationTypes.mockResolvedValue([])
    locationsService.getApprovalTypes.mockResolvedValue([])
    locationsService.getConvertedCellTypes.mockResolvedValue([])
    locationsService.getSpecialistCellTypes.mockResolvedValue([])
    locationsService.getUsedForTypes.mockResolvedValue([])
    locationsService.approveCertificationRequest.mockResolvedValue({ certificateId: 'new-certificate' } as never)
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  describe('change requests', () => {
    const decisions = [
      {
        name: 'approve',
        steps: async (session: ReturnType<typeof agent>) => {
          await session.get(`${requestUrl}/review`).expect(302)
          await session.get(`${requestUrl}/review/review`).expect(200)
          await session
            .post(`${requestUrl}/review/review`)
            .type('form')
            .send({ approveOrReject: 'APPROVE' })
            .expect(302, /review\/approve/)
          await session.get(`${requestUrl}/review/approve`).expect(200)
        },
        submit: (session: ReturnType<typeof agent>) =>
          session.post(`${requestUrl}/review/approve`).type('form').send({ confirmation: 'yes' }),
        apiCall: locationsService.approveCertificationRequest,
      },
      {
        name: 'reject',
        steps: async (session: ReturnType<typeof agent>) => {
          await session.get(`${requestUrl}/review`).expect(302)
          await session.get(`${requestUrl}/review/review`).expect(200)
          await session
            .post(`${requestUrl}/review/review`)
            .type('form')
            .send({ approveOrReject: 'REJECT' })
            .expect(302, /review\/reject/)
          await session.get(`${requestUrl}/review/reject`).expect(200)
        },
        submit: (session: ReturnType<typeof agent>) =>
          session.post(`${requestUrl}/review/reject`).type('form').send({ explanation: 'Not needed' }),
        apiCall: locationsService.rejectCertificationRequest,
      },
      {
        name: 'withdraw',
        steps: async (session: ReturnType<typeof agent>) => {
          await session.get(`${requestUrl}/withdraw`).expect(302)
          await session.get(`${requestUrl}/withdraw/withdraw`).expect(200)
        },
        submit: (session: ReturnType<typeof agent>) =>
          session.post(`${requestUrl}/withdraw/withdraw`).type('form').send({ explanation: 'Not needed' }),
        apiCall: locationsService.withdrawCertificationRequest,
      },
    ]

    it.each(['', '/review', '/review/review', '/withdraw', '/withdraw/withdraw'])(
      'rejects a mismatched GET to the request%s',
      async path => {
        stubRequest('MDI')

        await agent().get(`${requestUrl}${path}`).expect(404)
      },
    )

    it.each(['/review', '/withdraw'])('rejects a mismatched request that is no longer pending from %s', async path => {
      stubRequest('MDI', 'APPROVED')

      await agent().get(`${requestUrl}${path}`).expect(404)
    })

    it('shows a matching request', async () => {
      stubRequest('TST')

      await agent().get(requestUrl).expect(200)
    })

    it('allows a matching request at an assigned prison that is not the active caseload', async () => {
      stubRequest('MDI')
      const session = agent()
      const url = '/MDI/cell-certificate/change-requests/id1'

      await session.get(url).expect(200)
      await session.get(`${url}/withdraw`).expect(302)
      await session.get(`${url}/withdraw/withdraw`).expect(200)
      await session
        .post(`${url}/withdraw/withdraw`)
        .type('form')
        .send({ explanation: 'Not needed' })
        .expect(302)
        .expect('Location', '/MDI/cell-certificate/change-requests')

      expect(locationsService.withdrawCertificationRequest).toHaveBeenCalledTimes(1)
    })

    it('rejects a request at the active caseload when the address is for another assigned prison', async () => {
      stubRequest('TST')

      await agent().get('/MDI/cell-certificate/change-requests/id1').expect(404)
    })

    it('redirects a matching request that is no longer pending to its details', async () => {
      stubRequest('TST', 'APPROVED')

      await agent().get(`${requestUrl}/review`).expect(302).expect('Location', requestUrl)
    })

    it.each(decisions)('allows a matching request to be submitted: $name', async ({ steps, submit, apiCall }) => {
      stubRequest('TST')
      const session = agent()
      await steps(session)

      await submit(session).expect(302).expect('Location', '/TST/cell-certificate/change-requests')

      expect(apiCall).toHaveBeenCalledTimes(1)
      expect(sendNotification).toHaveBeenCalledTimes(1)
    })

    it.each(decisions)('rejects a mismatched submission: $name', async ({ steps, submit, apiCall }) => {
      stubRequest('TST')
      const session = agent()
      await steps(session)
      stubRequest('MDI')

      await submit(session).expect(404)

      expect(apiCall).not.toHaveBeenCalled()
      expect(getAllCertUserEmails).not.toHaveBeenCalled()
      expect(sendNotification).not.toHaveBeenCalled()
    })
  })

  describe('previous certificates', () => {
    it.each([true, false])('rejects a mismatched certificate when current is %s', async current => {
      locationsService.getCellCertificate.mockResolvedValue(CellCertificateFactory.build({ prisonId: 'MDI', current }))

      await agent().get(certificateUrl).expect(404)
    })

    it('shows a matching previous certificate', async () => {
      locationsService.getCellCertificate.mockResolvedValue(CellCertificateFactory.build())

      await agent().get(certificateUrl).expect(200)
    })

    it('shows a matching certificate at an assigned prison that is not the active caseload', async () => {
      locationsService.getCellCertificate.mockResolvedValue(CellCertificateFactory.build({ prisonId: 'MDI' }))

      await agent().get('/MDI/cell-certificate/cellCertificateId1').expect(200)
    })

    it('redirects a matching current certificate', async () => {
      locationsService.getCellCertificate.mockResolvedValue(CellCertificateFactory.build({ current: true }))

      await agent().get(certificateUrl).expect(302).expect('Location', '/TST/cell-certificate/current')
    })
  })
})
