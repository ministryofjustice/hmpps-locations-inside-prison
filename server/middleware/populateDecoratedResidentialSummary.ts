import { type NextFunction, Request, type Response } from 'express'
import logger from '../../logger'
import formatDaysAgo from '../formatters/formatDaysAgo'
import decorateLocation from '../decorators/location'
import { SummaryListRow } from '../@types/govuk'
import { DecoratedLocation } from '../decorators/decoratedLocation'
import canEditCna from '../utils/canEditCna'
import getLocationAttributesIncludePending from '../utils/getLocationAttributesIncludePending'
import { PrisonConfiguration } from '../data/types/locationsApi'
import config from '../config'
import paths from '../utils/paths'
import assertLocationBelongsToPrison from '../utils/assertLocationBelongsToPrison'

export function showChangeCapacityLink(location: DecoratedLocation, req: Request) {
  const { active, capacity, leafLevel, status } = location
  return (
    (active || status === 'DRAFT') &&
    capacity &&
    leafLevel &&
    !status.includes('LOCKED_') &&
    req.canAccess('change_cell_capacity')
  )
}

export function showChangeLocationCodeLink(location: DecoratedLocation, req: Request) {
  return location.status === 'DRAFT' && req.canAccess('change_location_code')
}

export function showChangeDoorNumberLink(location: DecoratedLocation, req: Request) {
  return (
    (location.active || location.status === 'DRAFT') &&
    !location.status.includes('LOCKED_') &&
    req.canAccess('change_door_number')
  )
}

export function showSanitationChangeLink(location: DecoratedLocation, req: Request) {
  return (
    (location.active || location.status === 'DRAFT') &&
    !location.status.includes('LOCKED_') &&
    req.canAccess('change_sanitation')
  )
}

export function showEditLocalNameLink(location: DecoratedLocation, req: Request) {
  return (
    (location.active || location.status === 'DRAFT') &&
    !location.status.includes('LOCKED_') &&
    req.canAccess('change_local_name')
  )
}

export function showEditCellTypeLinks(location: DecoratedLocation, req: Request) {
  return (
    (location.active || location.status === 'DRAFT') &&
    !location.status.includes('LOCKED_') &&
    req.canAccess('set_cell_type')
  )
}

export function showChangeUsedForLink(location: DecoratedLocation, req: Request) {
  return (
    (location.active || location.status === 'DRAFT') &&
    !location.status.includes('LOCKED_') &&
    location.raw.accommodationTypes.includes('NORMAL_ACCOMMODATION') &&
    req.canAccess('change_used_for')
  )
}

function localNameRow(location: DecoratedLocation, req: Request): SummaryListRow {
  const { localName } = location

  const row: SummaryListRow = { key: { text: 'Local name' } }

  if (localName) {
    row.value = { html: localName }

    if (showEditLocalNameLink(location, req)) {
      row.actions = {
        items: [
          {
            href: paths.location.removeLocalName(location),
            text: 'Remove',
            attributes: { 'aria-label': 'Remove local name' },
          },
          {
            href: paths.location.changeLocalName(location),
            text: 'Change',
            attributes: { 'aria-label': 'Change local name' },
          },
        ],
      }
    }
  } else if (showEditLocalNameLink(location, req)) {
    row.value = {
      html: `<a href="${paths.location.addLocalName(location)}" class="govuk-link">Add local name</a>`,
    }
  }

  return row
}

function cellTypesRow(location: DecoratedLocation, req: Request): SummaryListRow {
  const { specialistCellTypes } = location
  const row: SummaryListRow = { key: { text: 'Cell type' } }
  if (specialistCellTypes.length) {
    row.value = {
      html: specialistCellTypes.join('<br>'),
    }

    if (showEditCellTypeLinks(location, req)) {
      row.actions = {
        items: [
          {
            href: paths.location.removeCellType(location),
            text: 'Remove',
            attributes: {
              'aria-label': 'Remove cell type',
              'data-qa': 'remove-cell-type',
            },
          },
          {
            href: paths.location.changeCellType(location),
            text: 'Change',
            attributes: {
              'aria-label': 'Change cell type',
              'data-qa': 'change-cell-type',
            },
          },
        ],
      }
    }
  } else if (showEditCellTypeLinks(location, req)) {
    row.value = {
      html: `<a href="${paths.location.setCellType(location)}" class="govuk-link">Set cell type</a>`,
    }
  }
  return row
}

function usedForRow(location: DecoratedLocation, req: Request): SummaryListRow {
  const { usedFor } = location
  const row: SummaryListRow = {
    key: { text: 'Used for' },
    value: {
      html: usedFor.join('<br>') || '-',
    },
  }
  if (showChangeUsedForLink(location, req)) {
    row.actions = {
      items: [
        {
          href: paths.location.changeUsedFor(location),
          text: 'Change',
          attributes: {
            'aria-label': 'Change used for',
          },
        },
      ],
    }
  }
  return row
}

function locationCodeRow(location: DecoratedLocation, req: Request): SummaryListRow {
  const { pathHierarchy } = location
  const row: SummaryListRow = {
    key: { text: 'Location' },
    value: {
      html: pathHierarchy || '-',
    },
  }
  if (showChangeLocationCodeLink(location, req)) {
    row.actions = {
      items: [
        {
          href: paths.location.changeLocationCode(location),
          text: 'Change',
          attributes: {
            'aria-label': 'Change location',
          },
        },
      ],
    }
  }
  return row
}

function doorNumberRow(location: DecoratedLocation, req: Request): SummaryListRow {
  const row: SummaryListRow = {
    key: { text: 'Door number' },
    value: {
      html: location.cellMark || '-',
    },
  }
  if (showChangeDoorNumberLink(location, req)) {
    row.actions = {
      items: [
        {
          href: paths.location.changeDoorNumber(location),
          text: 'Change',
          attributes: {
            'aria-label': 'Change door number',
          },
        },
      ],
    }
  }
  return row
}

function sanitationRow(location: DecoratedLocation, req: Request): SummaryListRow {
  const row: SummaryListRow = {
    key: { text: 'Sanitation' },
    value: {
      html: location.inCellSanitation ? 'Yes' : 'No',
    },
  }
  if (showSanitationChangeLink(location, req)) {
    row.actions = {
      items: [
        {
          href: paths.location.changeSanitation(location),
          text: 'Change',
          attributes: {
            'aria-label': 'Change sanitation',
          },
        },
      ],
    }
  }
  return row
}

function showChangeNonResLink(location: DecoratedLocation, req: Request) {
  return !location.isResidential && req.canAccess('change_non_residential_type')
}

function nonResCellTypeRow(location: DecoratedLocation, req: Request) {
  const { convertedCellType, otherConvertedCellType } = location
  const text = otherConvertedCellType?.length ? `${convertedCellType} - ${otherConvertedCellType}` : convertedCellType
  const row: SummaryListRow = { key: { text: 'Non-residential room' }, value: { text } }

  if (showChangeNonResLink(location, req)) {
    row.actions = {
      items: [
        {
          href: paths.location.changeNonResidentialType(location),
          text: 'Change',
          attributes: {
            'aria-label': 'Change non-residential room',
          },
        },
      ],
    }
  }

  return row
}

function getLocationDetails(location: DecoratedLocation, prisonConfiguration: PrisonConfiguration, req: Request) {
  const details: SummaryListRow[] = []

  details.push(locationCodeRow(location, req))

  if (location.raw.locationType === 'CELL' && prisonConfiguration.certificationApprovalRequired === 'ACTIVE') {
    details.push(doorNumberRow(location, req))
  }

  if (!location.leafLevel) {
    details.push(localNameRow(location, req))
  }

  if (location.status === 'NON_RESIDENTIAL') {
    details.push(nonResCellTypeRow(location, req))
  } else {
    if (location.raw.locationType === 'CELL') {
      details.push(cellTypesRow(location, req))
    }

    details.push({
      key: { text: 'Accommodation type' },
      value: { html: location.accommodationTypes.join('<br>') || '-' },
    })

    details.push(usedForRow(location, req))

    if (location.raw.locationType === 'CELL' && prisonConfiguration.certificationApprovalRequired === 'ACTIVE') {
      details.push(sanitationRow(location, req))
    }
  }

  details.push({
    key: { text: 'Last updated' },
    value: {
      text: `${formatDaysAgo(location.lastModifiedDate)} by ${location.lastModifiedBy}`,
    },
    actions: {
      items: [
        {
          text: 'View history',
          href: paths.location.history(location.prisonId, location.id),
        },
      ],
    },
  })

  return details
}

export default async function populateDecoratedResidentialSummary(req: Request, res: Response, next?: NextFunction) {
  const { locationsService, manageUsersService } = req.services
  const { systemToken } = req.session
  const { locationId, prisonId, user } = res.locals

  try {
    const apiData = await locationsService.getResidentialSummary(systemToken, prisonId, locationId)
    if ('parentLocation' in apiData) {
      assertLocationBelongsToPrison(apiData.parentLocation, prisonId)
    }
    const prisonConfiguration = await locationsService.getPrisonConfiguration(systemToken, prisonId)
    const residentialSummary: {
      location?: DecoratedLocation
      locationDetails?: SummaryListRow[]
      subLocationName: string
      subLocations: DecoratedLocation[]
      summaryCards: {
        title: string
        type: string
        text: string
        linkHref?: string
        linkLabel?: string
        linkAriaLabel?: string
      }[]
      wingStructure?: string[]
    } = {
      subLocationName: apiData.subLocationName,
      subLocations: await Promise.all(
        apiData.subLocations.map(location => {
          return decorateLocation({
            location,
            locationsService,
            manageUsersService,
            systemToken,
            userToken: user.token,
            limited: true,
          })
        }),
      ),
      summaryCards: [],
    }

    res.locals.topLevelLocationType = apiData.topLevelLocationType
    res.locals.locationHierarchy = apiData.locationHierarchy

    if ('parentLocation' in apiData) {
      residentialSummary.wingStructure = apiData.wingStructure
      residentialSummary.location = await decorateLocation({
        location: apiData.parentLocation,
        locationsService,
        manageUsersService,
        systemToken,
        userToken: user.token,
      })

      residentialSummary.locationDetails = getLocationDetails(residentialSummary.location, prisonConfiguration, req)

      if (residentialSummary.location.status !== 'NON_RESIDENTIAL') {
        const changeLink: { linkHref?: string; linkLabel?: string } = {}
        const cnaLink: typeof changeLink & { linkAriaLabel?: string } = {}
        const workingCapLink: { linkAriaLabel?: string } = {}
        const maxCapLink: { linkAriaLabel?: string } = {}

        if (showChangeCapacityLink(residentialSummary.location, req)) {
          changeLink.linkHref = paths.location.changeCellCapacity(residentialSummary.location)
          changeLink.linkLabel = 'Change'
          workingCapLink.linkAriaLabel = 'Change working capacity'
          maxCapLink.linkAriaLabel = 'Change maximum capacity'

          if (canEditCna(prisonConfiguration)) {
            Object.assign(cnaLink, changeLink)
            cnaLink.linkAriaLabel = 'Change CNA'
          }
        }

        const { numberOfCellLocations } = residentialSummary.location
        const { certifiedNormalAccommodation, maxCapacity, workingCapacity } = getLocationAttributesIncludePending(
          residentialSummary.location,
        )

        if (
          prisonConfiguration.certificationApprovalRequired === 'ACTIVE' &&
          (residentialSummary.location.status.includes('DRAFT') || residentialSummary.location.leafLevel)
        ) {
          residentialSummary.summaryCards.push({
            title: 'Baseline CNA',
            type: 'cna',
            text: numberOfCellLocations ? `${certifiedNormalAccommodation}` : '-',
            ...cnaLink,
          })
        }

        residentialSummary.summaryCards.push(
          {
            title: 'Working capacity',
            type: 'working-capacity',
            text: numberOfCellLocations ? workingCapacity.toString() : '-',
            ...changeLink,
            ...workingCapLink,
          },
          {
            title: 'Maximum capacity',
            type: 'maximum-capacity',
            text: numberOfCellLocations ? maxCapacity.toString() : '-',
            ...changeLink,
            ...maxCapLink,
          },
        )

        if (!residentialSummary.location.status.includes('DRAFT') && !residentialSummary.location.leafLevel) {
          residentialSummary.summaryCards.push({
            title: 'Inactive cells',
            type: 'inactive-cells',
            text: apiData.parentLocation.inactiveCells.toString(),
            ...(apiData.parentLocation.inactiveCells > 0
              ? {
                  linkHref: paths.location.inactiveCells(prisonId, apiData.parentLocation.id),
                  linkLabel: 'View',
                }
              : {}),
          })
        }

        if (config.developerMode) {
          const prisonerLocations = await req.services.locationsService.getPrisonersInLocation(
            req.session.systemToken,
            locationId as string,
          )

          residentialSummary.summaryCards.push({
            title: '[DEV] Occupants',
            type: 'occupants',
            text: `${prisonerLocations
              .reduce((acc, location) => acc + (location?.prisoners?.length || 0), 0)
              .toString()} = ${prisonerLocations.flatMap(l => l.prisoners.flatMap(p => p.prisonerNumber))}`,
          })
        }
      }
    } else if ('prisonSummary' in apiData) {
      const changeLink: { linkHref?: string; linkLabel?: string; linkAriaLabel?: string } = {}
      if (req.canAccess('change_signed_operational_capacity')) {
        changeLink.linkHref = paths.prison.changeSignedOperationalCapacity(prisonId)
        changeLink.linkLabel = 'Change'
        changeLink.linkAriaLabel = 'Change signed operational capacity'
      }
      residentialSummary.summaryCards.push(
        {
          title: 'Working capacity',
          type: 'working-capacity',
          text: apiData.prisonSummary.workingCapacity.toString(),
        },
        {
          title: 'Signed operational capacity',
          type: 'signed-operational-capacity',
          text: apiData.prisonSummary.signedOperationalCapacity.toString(),
          ...changeLink,
        },
        { title: 'Maximum capacity', type: 'maximum-capacity', text: apiData.prisonSummary.maxCapacity.toString() },
      )
    }
    res.locals.decoratedResidentialSummary = residentialSummary

    if (next) {
      next()
    }
  } catch (error) {
    logger.error(error, `Failed to populate residential summary for: prisonId: ${prisonId}, locationId: ${locationId}`)

    if (next) {
      next(error)
      return
    }

    throw error
  }
}
