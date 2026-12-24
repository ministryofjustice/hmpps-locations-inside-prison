import type { Express } from 'express'
import request from 'supertest'
import { jest } from '@jest/globals'
import { AuditService } from '@ministryofjustice/hmpps-audit-client'
import { appWithAllRoutes, user } from '../testutils/appSetup'
import AuthService from '../../services/authService'
import LocationsService from '../../services/locationsService'
import PrisonService from '../../services/prisonService'
import ManageUsersService from '../../services/manageUsersService'
import paths from '../../utils/paths'
import config from '../../config'

jest.mock('@ministryofjustice/hmpps-audit-client')
jest.mock('../../services/authService')
jest.mock('../../services/locationsService')
jest.mock('../../services/prisonService')
jest.mock('../../services/manageUsersService')

const auditService = new AuditService(null) as jest.Mocked<AuditService>
const authService = new AuthService(null) as jest.Mocked<AuthService>
const locationsService = new LocationsService(null) as jest.Mocked<LocationsService>
const prisonService = new PrisonService(null) as jest.Mocked<PrisonService>
const manageUsersService = new ManageUsersService(null) as jest.Mocked<ManageUsersService>

const buildApp = (userRoles: string[], production = false, caseloads = user.caseloads): Express =>
  appWithAllRoutes({
    production,
    services: { auditService, authService, locationsService, prisonService, manageUsersService },
    userSupplier: () => ({ ...user, userRoles, caseloads }),
  })

beforeEach(() => {
  authService.getSystemClientToken.mockResolvedValue('token')
  manageUsersService.getCaseloads.mockResolvedValue([{ id: 'TST', name: 'Test' }])
  locationsService.getPrisonConfiguration.mockResolvedValue({
    prisonId: 'TST',
    resiLocationServiceActive: 'ACTIVE',
    nonResiServiceActive: 'ACTIVE',
    includeSegregationInRollCount: 'INACTIVE',
    certificationApprovalRequired: 'ACTIVE',
  })
  locationsService.getCellCertificateImports.mockResolvedValue([])
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('viewing cell certificate imports', () => {
  // Only the roles that can run an import reach these pages at all.
  it.each([['MANAGE_RES_LOCATIONS_ADMIN'], ['RESI__CERT_VIEWER']])('is allowed for %s', async role => {
    await request(buildApp([role]))
      .get(paths.prison.cellCertificateImports('TST'))
      .expect(200)
      .expect('Content-Type', /html/)
  })

  it.each([
    ['MANAGE_RESIDENTIAL_LOCATIONS'],
    ['MANAGE_RES_LOCATIONS_OP_CAP'],
    ['RESI__CERT_REVIEWER'],
    ['SOME_OTHER_ROLE'],
  ])('is refused for %s', async role => {
    await request(buildApp([role]))
      .get(paths.prison.cellCertificateImports('TST'))
      .expect(403)
      .expect('Content-Type', /html/)
      .expect(response => {
        expect(response.headers.location).toBeUndefined()
        expect(response.text).toContain('You do not have permission to access this page')
      })
  })

  it.each([false, true])('renders the permission page with production=%s', async production => {
    const response = await request(buildApp([], production)).get(paths.prison.cellCertificateImports('TST')).expect(403)

    expect(response.text).toContain('You need permission to access this part of the Residential locations service.')
    expect(response.text).toContain('If you think you should have access, email')
    expect(response.text).toContain('href="mailto:moveaprisoner-gg@justice.gov.uk"')
    expect(response.text).toContain('Go to Digital Prison Services')
    expect(response.text).toContain(`href="${config.services.dps}"`)
    expect(response.text).not.toContain('Missing permission')
    expect(response.text).not.toContain('Any information you entered has not been saved')
  })
})

// The templates read `imports` / `certificateImport` from the locals; Nunjucks renders a mistyped name
// as nothing rather than failing, so render the populated branches rather than only the empty ones.
describe('rendering an import', () => {
  const finishedImport = {
    id: 'import-1',
    prisonId: 'TST',
    status: 'FINISHED' as const,
    totalRecords: 3,
    processedRecords: 2,
    skippedRecords: 1,
    failedRecords: 0,
    discrepancyRecords: 1,
    requestedBy: 'USER1',
    requestedDate: '2024-01-01T10:00:00',
    locations: [
      {
        locationKey: 'TST-A-1-001',
        status: 'PROCESSED' as const,
        maxCapacity: 2,
        workingCapacity: 1,
        previousWorkingCapacity: 2,
        workingCapacityMismatch: true,
      },
    ],
  }

  it('lists each import, linking to its report', async () => {
    locationsService.getCellCertificateImports.mockResolvedValue([finishedImport])

    const response = await request(buildApp(['MANAGE_RES_LOCATIONS_ADMIN']))
      .get(paths.prison.cellCertificateImports('TST'))
      .expect(200)

    expect(response.text).toContain(`${paths.prison.cellCertificateImports('TST')}/import/import-1`)
    expect(response.text).toContain('Complete')
  })

  it('shows the summary and cells on the report', async () => {
    locationsService.getCellCertificateImport.mockResolvedValue(finishedImport)

    const response = await request(buildApp(['MANAGE_RES_LOCATIONS_ADMIN']))
      .get(`${paths.prison.cellCertificateImports('TST')}/import/import-1`)
      .expect(200)

    expect(response.text).toContain('USER1')
    expect(response.text).toContain('TST-A-1-001')
    expect(response.text).toContain('Certified 1')
  })

  // The central team shares a preview's link with the prison, whose staff may hold no Residential locations role
  describe('a shared report', () => {
    const sharedPreview = {
      ...finishedImport,
      mode: 'PREVIEW' as const,
      locations: [
        {
          ...finishedImport.locations[0],
          inactive: true,
          deactivatedReason: 'REFURBISHMENT',
          specialistCellTypes: ['DRY'],
        },
      ],
    }

    beforeEach(() => {
      locationsService.getDeactivatedReasons.mockResolvedValue({ REFURBISHMENT: 'Refurbishment' })
      locationsService.getSpecialistCellTypeDescriptions.mockResolvedValue({ DRY: 'Dry cell' })
    })

    it('opens for someone at the prison with no Residential locations role, without the option to continue', async () => {
      locationsService.getCellCertificateImport.mockResolvedValue(sharedPreview)

      const response = await request(buildApp([]))
        .get(`${paths.prison.cellCertificateImports('TST')}/import/import-1`)
        .expect(200)

      expect(response.text).toContain('TST-A-1-001')
      expect(response.text).toContain('data-qa="location-inactive-tag"')
      expect(response.text).toContain('Refurbishment')
      expect(response.text).toContain('Dry cell')
      expect(response.text).toContain('data-qa="copy-link-button"')
      expect(response.text).not.toContain('data-qa="continue-button"')
    })

    it('offers to continue to someone who can run imports', async () => {
      locationsService.getCellCertificateImport.mockResolvedValue(sharedPreview)

      const response = await request(buildApp(['MANAGE_RES_LOCATIONS_ADMIN']))
        .get(`${paths.prison.cellCertificateImports('TST')}/import/import-1`)
        .expect(200)

      expect(response.text).toContain('data-qa="continue-button"')
    })

    it('does not let someone who cannot run imports continue one', async () => {
      await request(buildApp([]))
        .post(`${paths.prison.cellCertificateImports('TST')}/import/import-1/continue`)
        .expect(403)

      expect(locationsService.continueCellCertificatePreview).not.toHaveBeenCalled()
    })

    it('continues a preview that belongs to the prison', async () => {
      locationsService.getCellCertificateImport.mockResolvedValue(sharedPreview)
      locationsService.continueCellCertificatePreview.mockResolvedValue({ ...finishedImport, id: 'import-2' })

      await request(buildApp(['MANAGE_RES_LOCATIONS_ADMIN']))
        .post(`${paths.prison.cellCertificateImports('TST')}/import/import-1/continue`)
        .expect(302)
        .expect('Location', `${paths.prison.cellCertificateImports('TST')}/import/import-2`)

      expect(locationsService.continueCellCertificatePreview).toHaveBeenCalledTimes(1)
    })

    // The prison in the address is what decides, not the one the user has selected
    it('continues a preview at another prison in the user’s caseloads', async () => {
      const caseloads = [
        { id: 'TST', name: 'Test' },
        { id: 'OTH', name: 'Other' },
      ]
      manageUsersService.getCaseloads.mockResolvedValue(caseloads)
      locationsService.getPrisonConfiguration.mockResolvedValue({
        prisonId: 'OTH',
        resiLocationServiceActive: 'ACTIVE',
        nonResiServiceActive: 'ACTIVE',
        includeSegregationInRollCount: 'INACTIVE',
        certificationApprovalRequired: 'ACTIVE',
      })
      locationsService.getCellCertificateImport.mockResolvedValue({ ...sharedPreview, prisonId: 'OTH' })
      locationsService.continueCellCertificatePreview.mockResolvedValue({ ...finishedImport, id: 'import-2' })

      await request(buildApp(['MANAGE_RES_LOCATIONS_ADMIN'], false, caseloads))
        .post(`${paths.prison.cellCertificateImports('OTH')}/import/import-1/continue`)
        .expect(302)
        .expect('Location', `${paths.prison.cellCertificateImports('OTH')}/import/import-2`)

      expect(locationsService.continueCellCertificatePreview).toHaveBeenCalledTimes(1)
    })

    it('does not continue a preview under a prison it does not belong to', async () => {
      locationsService.getCellCertificateImport.mockResolvedValue({ ...sharedPreview, prisonId: 'OTH' })
      locationsService.continueCellCertificatePreview.mockResolvedValue({ ...finishedImport, id: 'import-2' })

      const response = await request(buildApp(['MANAGE_RES_LOCATIONS_ADMIN']))
        .post(`${paths.prison.cellCertificateImports('TST')}/import/import-1/continue`)
        .expect(404)

      expect(response.text).toContain('Page not found')
      expect(locationsService.continueCellCertificatePreview).not.toHaveBeenCalled()
    })

    it('is not found under a prison the import does not belong to', async () => {
      locationsService.getCellCertificateImport.mockResolvedValue({ ...sharedPreview, prisonId: 'OTH' })

      await request(buildApp([]))
        .get(`${paths.prison.cellCertificateImports('TST')}/import/import-1`)
        .expect(404)
    })
  })
})

describe('starting a new cell certificate import', () => {
  it.each([['MANAGE_RES_LOCATIONS_ADMIN'], ['RESI__CERT_VIEWER']])('is allowed for %s', async role => {
    await request(buildApp([role]))
      .get(`${paths.prison.cellCertificateImports('TST')}/new`)
      .expect(302)
      .expect('Location', `${paths.prison.cellCertificateImports('TST')}/new/upload`)
  })

  it.each([['MANAGE_RESIDENTIAL_LOCATIONS'], ['MANAGE_RES_LOCATIONS_OP_CAP']])('is refused for %s', async role => {
    await request(buildApp([role]))
      .get(`${paths.prison.cellCertificateImports('TST')}/new`)
      .expect(403)
      .expect('Content-Type', /html/)
  })
})
