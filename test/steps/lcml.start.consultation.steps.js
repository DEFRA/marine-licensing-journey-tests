import { When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import {
  PREPARE_FOR_CONSULTATION_TASK,
  START_CONSULTATION_TASK,
  launchD365Browser,
  loginToD365,
  verifyD365Login,
  openMarineLicenceCaseInD365,
  completeSiteCheckTask,
  completePublicRegisterTask,
  openWfdTask,
  completeWfdReview,
  completePublicNoticeTask,
  completeAllMarinePlanPolicyTasks,
  openPrepareForConsultationTask,
  readPrepareForConsultationTask,
  openAddConsultee,
  readConsulteeFormFields,
  searchConsulteeOrganisations,
  fillConsultee,
  addConsultee,
  savePrepareForConsultationTask,
  readCaseTaskRows,
  readCaseStatus,
  readStartConsultationTask,
  saveStartConsultationTask,
  waitForCaseTaskLink,
  waitForCaseTaskStatus,
  waitForCaseStatus
} from '../support/d365.js'
import { getConfig } from '../support/config.js'
import { loginWithRealDefraId, acceptCookies } from '../support/auth.js'
import ConsultationsPage from '../pages/consultations.page.js'

const CONSULTATION_TIMEOUT = 1_800_000
const CONSULTEE_ORGANISATION = {
  organisationId: '12db77a8-3f24-f111-8341-000d3a495719',
  organisationName: 'Test name'
}
const CONSULTATION_TYPES = {
  'request for advice': {
    type: 'Request for advice',
    notes: 'Journey test advice requested from the consultee.',
    path: /^\/marine-licence\/request-for-advice\/[a-f0-9]{24}$/,
    heading: 'Request for advice for a marine licence application',
    respond: (main) =>
      main.locator('.govuk-button', { hasText: 'Respond to the request' })
  },
  'application notification': {
    type: 'Application notification',
    path: /^\/marine-licence\/notification-of-application\/[a-f0-9]{24}$/,
    heading: 'Notification of a marine licence application',
    respond: (main) =>
      main.getByRole('link', { name: 'Respond to the notification' })
  }
}
// Days to respond for all consultees, set in Prepare for consultation: one of
// the 14, 21 or 28 the form offers.
const DAYS_TO_RESPOND = 21
const CONSULTEE_SIGN_IN_ATTEMPTS = 3
const NOT_A_CONSULTEE = 'Dredging Co'
const CONSULTEE_RESPONSE =
  'Journey test advice: no objection to the works.\nAvoid the bird nesting season from March to August.'
const NOTES_FIELD = 'Notes for the organisation'
const SITE_CHECK_NOTICE =
  'You cannot start this task until you complete the Site check task.'
const NOT_STARTED_NOTICE =
  'You cannot start consultation until the required assessment tasks are complete.'
const EXPLANATION = [
  'The required assessment tasks are complete. You can now start consultation for this case.',
  'The application is published on the public register.',
  'Application notifications and requests for advice are sent to the organisations you selected in Prepare for consultation',
  'The case status changes to Consultation.'
]

function consulteeFor(consultationType) {
  const { type, notes } = CONSULTATION_TYPES[consultationType]
  return { ...CONSULTEE_ORGANISATION, type, ...(notes && { notes }) }
}

function acceptLeavePrompts(page) {
  page.on('dialog', (dialog) => dialog.accept().catch(() => {}))
}

async function returnTo(page, url) {
  await page.goto(url)
  await page.waitForLoadState('load')
}

async function prepareSnapshot(page) {
  await waitForCaseTaskLink(
    page,
    page.getByRole('link', { name: PREPARE_FOR_CONSULTATION_TASK }).first(),
    PREPARE_FOR_CONSULTATION_TASK
  )
  const tasks = await readCaseTaskRows(page)
  const { caseUrl, taskUrl } = await openPrepareForConsultationTask(page)
  const form = await readPrepareForConsultationTask(page, {
    expectLocked: tasks.includes(
      `${PREPARE_FOR_CONSULTATION_TASK} Cannot start yet`
    )
  })
  return { caseUrl, taskUrl, tasks, form }
}

async function startConsultationSnapshot(page) {
  await waitForCaseTaskLink(
    page,
    page.getByRole('link', { name: START_CONSULTATION_TASK }).first(),
    START_CONSULTATION_TASK
  )
  return {
    tasks: await readCaseTaskRows(page),
    form: await readStartConsultationTask(page)
  }
}

async function checkAddConsultee(page, taskUrl) {
  await openAddConsultee(page)
  const notFlagged = await searchConsulteeOrganisations(page, NOT_A_CONSULTEE)
  const flagged = await searchConsulteeOrganisations(
    page,
    CONSULTEE_ORGANISATION.organisationName
  )
  await fillConsultee(page, consulteeFor('request for advice'))
  const adviceFields = await readConsulteeFormFields(page)
  await fillConsultee(page, { type: 'Application notification' })
  const notificationFields = await readConsulteeFormFields(page)
  await returnTo(page, taskUrl)
  return { notFlagged, flagged, adviceFields, notificationFields }
}

async function completeAssessmentTasks(page, caseUrl) {
  await completePublicRegisterTask(page, {
    relatesTo: 'Commercial or industrial confidentiality',
    commercial: {
      decision: 'Disagree',
      rationale: 'Journey test rationale for the withholding decision.',
      tellApplicant: 'Journey test message about the withholding request.'
    },
    markComplete: true
  })
  await openWfdTask(page)
  expect(await completeWfdReview(page)).toBe('Done')
  await returnTo(page, caseUrl)
  const { status: publicNotice } = await completePublicNoticeTask(page, {
    requirement: 'None',
    reason: 'Journey test: no public notices are needed for these works.'
  })
  expect(publicNotice).toBe('Done')
  return completeAllMarinePlanPolicyTasks(
    page,
    'Compliant',
    'Journey test decision for this policy'
  )
}

When(
  /^the caseworker starts a consultation in D365 and the consultee responds to the (request for advice|application notification)$/,
  { timeout: CONSULTATION_TIMEOUT },
  async function (consultationType) {
    const { browser, page } = await launchD365Browser()
    this.d365Browser = browser
    this.d365Page = page
    acceptLeavePrompts(page)
    await loginToD365(page)
    await verifyD365Login(page)
    await openMarineLicenceCaseInD365(page, this.data.applicationReference)
    const consultation = { consultationType }
    this.data.consultation = consultation

    consultation.prepareBeforeSiteCheck = await prepareSnapshot(page)
    const { caseUrl } = consultation.prepareBeforeSiteCheck
    await returnTo(page, caseUrl)
    await completeSiteCheckTask(page)
    await waitForCaseTaskStatus(page, PREPARE_FOR_CONSULTATION_TASK, 'To do')
    consultation.prepareAfterSiteCheck = await prepareSnapshot(page)
    const { taskUrl } = consultation.prepareAfterSiteCheck
    consultation.addConsultee = await checkAddConsultee(page, taskUrl)

    await returnTo(page, caseUrl)
    consultation.startAfterSiteCheck = await startConsultationSnapshot(page)
    consultation.marinePlanPolicyTasks = await completeAssessmentTasks(
      page,
      caseUrl
    )
    consultation.startBeforePreparation = await startConsultationSnapshot(page)

    await returnTo(page, taskUrl)
    consultation.consulteeAdded = await addConsultee(
      page,
      taskUrl,
      consulteeFor(consultationType)
    )
    consultation.consultees = (
      await readPrepareForConsultationTask(page)
    ).consultees
    consultation.prepareSavedUnticked = await savePrepareForConsultationTask(
      page,
      caseUrl,
      { complete: false, daysToRespond: DAYS_TO_RESPOND }
    )
    consultation.prepareSavedTicked = await savePrepareForConsultationTask(
      page,
      caseUrl,
      { complete: true, daysToRespond: DAYS_TO_RESPOND }
    )

    consultation.startAfterPreparation = {
      tasks: await waitForCaseTaskStatus(
        page,
        START_CONSULTATION_TASK,
        'To do'
      ),
      form: await readStartConsultationTask(page)
    }
    consultation.caseStatusBeforeStart = await readCaseStatus(page)
    await saveStartConsultationTask(page, { confirm: false })
    consultation.startSavedUnconfirmed = {
      tasks: await readCaseTaskRows(page),
      caseStatus: await readCaseStatus(page)
    }
    await saveStartConsultationTask(page, { confirm: true })
    consultation.startSavedConfirmed = {
      tasks: await waitForCaseTaskStatus(page, START_CONSULTATION_TASK, 'Done'),
      caseStatus: await waitForCaseStatus(page, 'Consultation')
    }

    consultation.consultee = await respondAsConsultee(
      this,
      CONSULTATION_TYPES[consultationType]
    )
  }
)

Then(
  'Prepare for consultation could only be started once the Site check was Done',
  function () {
    const { prepareBeforeSiteCheck: before, prepareAfterSiteCheck: after } =
      this.data.consultation
    expect(before.tasks).toContain('Site check To do')
    expect(before.tasks).toContain(
      `${PREPARE_FOR_CONSULTATION_TASK} Cannot start yet`
    )
    expect(before.form.completeDisabled).toBe(true)
    expect(before.form.notices).toContain(SITE_CHECK_NOTICE)

    expect(after.tasks).toContain('Site check Done')
    expect(after.tasks).toContain(`${PREPARE_FOR_CONSULTATION_TASK} To do`)
    expect(after.form.completeDisabled).toBe(false)
    expect(after.form.addConsulteeShown).toBe(true)
    expect(after.form.columns).toEqual(['Organisation', 'Consultation type'])
    expect(after.form.consultees).toEqual([])
  }
)

Then(
  'Add consultee offered only consultee organisations, and asked for notes only for a request for advice',
  function () {
    const { notFlagged, flagged, adviceFields, notificationFields } =
      this.data.consultation.addConsultee
    expect(notFlagged.join(' | ')).not.toContain(NOT_A_CONSULTEE)
    expect(flagged.join(' | ')).toContain(
      CONSULTEE_ORGANISATION.organisationName
    )
    expect(adviceFields).toEqual(
      expect.arrayContaining(['Organisation', 'Consultation type', NOTES_FIELD])
    )
    expect(notificationFields).toEqual(
      expect.arrayContaining(['Organisation', 'Consultation type'])
    )
    expect(notificationFields).not.toContain(NOTES_FIELD)
  }
)

Then(
  'Prepare for consultation was "In progress" when saved unticked and "Done" when saved ticked',
  function () {
    const {
      consultationType,
      consulteeAdded,
      consultees,
      prepareSavedUnticked,
      prepareSavedTicked
    } = this.data.consultation
    expect(consulteeAdded.saved, consulteeAdded.notices.join(' | ')).toBe(true)
    expect(consultees).toEqual([
      {
        organisation: CONSULTEE_ORGANISATION.organisationName,
        type: CONSULTATION_TYPES[consultationType].type
      }
    ])
    expect(prepareSavedUnticked).toBe('In progress')
    expect(prepareSavedTicked).toBe('Done')
  }
)

Then(
  'Start consultation could only be started once Prepare for consultation was Done, and starting it moved the case from {string} to {string}',
  function (statusBefore, statusAfter) {
    const {
      startAfterSiteCheck,
      startBeforePreparation,
      startAfterPreparation,
      marinePlanPolicyTasks,
      caseStatusBeforeStart,
      startSavedUnconfirmed,
      startSavedConfirmed
    } = this.data.consultation
    for (const { tasks, form } of [
      startAfterSiteCheck,
      startBeforePreparation
    ]) {
      expect(tasks.at(-1)).toBe(`${START_CONSULTATION_TASK} Cannot start yet`)
      expect(form.confirmation.disabled).toBe(true)
      expect(form.notices).toContain(NOT_STARTED_NOTICE)
    }
    expect(startBeforePreparation.tasks).toEqual([
      'Site check Done',
      'Public register Done',
      'Water Framework Directive (WFD) Done',
      `${PREPARE_FOR_CONSULTATION_TASK} To do`,
      'Public notice Done',
      `${START_CONSULTATION_TASK} Cannot start yet`
    ])
    expect(marinePlanPolicyTasks).toBeGreaterThan(0)

    expect(startAfterPreparation.tasks.at(-1)).toBe(
      `${START_CONSULTATION_TASK} To do`
    )
    expect(startAfterPreparation.form.confirmation).toEqual({
      label: 'I confirm that this case is ready to start consultation',
      disabled: false,
      ticked: false
    })
    for (const line of EXPLANATION) {
      expect(startAfterPreparation.form.explanation).toContain(line)
    }

    expect(caseStatusBeforeStart).toBe(statusBefore)
    expect(startSavedUnconfirmed.tasks.at(-1)).toBe(
      `${START_CONSULTATION_TASK} To do`
    )
    expect(startSavedUnconfirmed.caseStatus).toBe(statusBefore)
    expect(startSavedConfirmed.tasks.at(-1)).toBe(
      `${START_CONSULTATION_TASK} Done`
    )
    expect(startSavedConfirmed.caseStatus).toBe(statusAfter)
  }
)

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
]

function todayInLondon() {
  const [year, month, day] = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/London'
  })
    .format(new Date())
    .split('-')
    .map(Number)
  return `${day} ${MONTHS[month - 1]} ${year}`
}

// Whole days since the epoch for a "10 Dec 2026" date, so dates can be
// compared and subtracted.
function dayNumber(text) {
  const [day, month, year] = text.split(' ')
  return Date.UTC(Number(year), MONTHS.indexOf(month), Number(day)) / 86_400_000
}

const OPEN_COLUMNS = [
  'Application name',
  'Reference',
  'Marine plan area',
  'Type',
  'Status',
  'Closing date',
  'Received',
  'Assigned to'
]
const OPEN_STATUSES = ['Response needed', 'For information']
const byText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' })
  .compare

// The countdown a closing date shows: only for a request for advice closing
// within 7 days, orange from 7 to 3 days and red from 2 days.
function expectedCountdown(type, daysLeft) {
  if (type !== 'Request for advice' || daysLeft > 7) {
    return { countdown: null, colour: null, bold: false }
  }
  const countdowns = { 0: 'Closes today', 1: 'Closes tomorrow' }
  return {
    countdown: countdowns[daysLeft] ?? `Closes in ${daysLeft} days`,
    colour: daysLeft <= 2 ? 'red' : 'orange',
    bold: true
  }
}

function closingDay(row) {
  const [date] = row['Closing date'].lines
  return date === '-' ? null : dayNumber(date)
}

async function signInAsConsultee(world) {
  const userId = process.env.CONSULTEE_DEFRA_ID_USER_ID
  const password = process.env.CONSULTEE_DEFRA_ID_USER_PASSWORD
  if (!userId || !password) {
    throw new Error(
      'CONSULTEE_DEFRA_ID_USER_ID and CONSULTEE_DEFRA_ID_USER_PASSWORD environment variables are required to sign in as the consultee'
    )
  }
  const config = getConfig()
  const consultations = new URL('/consultations', config.baseURL).toString()
  // Both examples sign in as the same consultee and usually get there at the
  // same moment, when one or both sign-ins can stall, so wait and try again.
  for (let attempt = 1; ; attempt++) {
    const context = await world.browserContext.browser().newContext({
      viewport: { width: 1920, height: 1080 }
    })
    world.consulteeContext = context
    const page = await context.newPage()
    page.setDefaultTimeout(30_000)
    try {
      await page.goto(consultations)
      await loginWithRealDefraId(page, { userId, password })
      await acceptCookies(page)
      if (!ConsultationsPage.PATH.test(new URL(page.url()).pathname)) {
        await page.goto(consultations)
      }
      return page
    } catch (error) {
      await context.close()
      if (attempt === CONSULTEE_SIGN_IN_ATTEMPTS) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 20_000))
    }
  }
}

async function waitForConsultationRow(page, reference) {
  const dashboard = new ConsultationsPage(page)
  const row = dashboard.rows.filter({ hasText: reference })
  for (let attempt = 1; attempt <= 18; attempt++) {
    if (await row.count()) {
      return dashboard
    }
    await page.waitForTimeout(10_000)
    await page.reload()
    await page.waitForLoadState('load')
  }
  return dashboard
}

async function readRows(dashboard) {
  const headings = await dashboard.headings()
  const rows = (await dashboard.rowDetails()).map((cells) =>
    Object.fromEntries(headings.map(({ text }, i) => [text, cells[i]]))
  )
  return { headings, rows }
}

async function readDashboard(dashboard, reference) {
  const { headings, rows } = await readRows(dashboard)
  return {
    heading: await dashboard.heading.innerText(),
    headerLinks: await dashboard.headerLinks.allInnerTexts(),
    currentHeaderLink: await dashboard.currentHeaderLink.innerText(),
    phaseBannerShown: await dashboard.phaseBanner.isVisible(),
    organisationShown: await dashboard
      .organisationName(CONSULTEE_ORGANISATION.organisationName)
      .isVisible(),
    openTab: (await dashboard.openTab.innerText()).trim(),
    openTabCurrent: await dashboard.openTab.getAttribute('aria-current'),
    headings,
    rows,
    row: rows.filter((row) => row.Reference?.lines[0] === reference)
  }
}

// Clicks the Reference heading twice, reading the sort and the order of the
// references after each click.
async function sortByReferenceTwice(dashboard) {
  const sorts = []
  for (let click = 0; click < 2; click++) {
    await dashboard.sortBy('Reference')
    const { headings, rows } = await readRows(dashboard)
    sorts.push({
      sort: headings.find(({ text }) => text === 'Reference').sort,
      references: rows.map((row) => row.Reference.lines[0])
    })
  }
  return sorts
}

async function openRequest(page, dashboard, projectName, consultationType) {
  await dashboard.rows
    .getByRole('link', { name: projectName, exact: true })
    .click()
  await page.waitForLoadState('load')
  return readRequest(page, consultationType)
}

async function readRequest(page, consultationType) {
  const main = page.locator('main')
  return {
    path: new URL(page.url()).pathname,
    caption: await main.locator('.govuk-caption-l').innerText(),
    heading: await main.locator('h1').innerText(),
    backHref: await page
      .getByRole('link', { name: 'Back', exact: true })
      .getAttribute('href'),
    respondActions: await consultationType.respond(main).count(),
    response: await main
      .locator('h2:has-text("Your response") + p')
      .innerText()
      .catch(() => null)
  }
}

async function respondAsConsultee(world, consultationType) {
  const reference = world.data.applicationReference
  const { projectName } = world.data
  try {
    const page = await signInAsConsultee(world)
    let dashboard = await waitForConsultationRow(page, reference)
    const before = await readDashboard(dashboard, reference)
    const referenceSorts = await sortByReferenceTwice(dashboard)
    const request = await openRequest(
      page,
      dashboard,
      projectName,
      consultationType
    )

    await consultationType.respond(page.locator('main')).click()
    await page.waitForURL(/\/consultation-response\//)
    const responsePage = {
      caption: await page.locator('main .govuk-caption-l').innerText(),
      heading: await page.locator('main h1').innerText()
    }
    await page.locator('#consultationResponse').fill(CONSULTEE_RESPONSE)
    await page.getByRole('button', { name: 'Send response' }).click()
    await page.waitForURL(ConsultationsPage.PATH)

    dashboard = new ConsultationsPage(page)
    const after = await readDashboard(dashboard, reference)
    // A responded consultation is no longer open, so it is reopened by its
    // address rather than from the Open list.
    await page.goto(new URL(request.path, page.url()).toString())
    await page.waitForLoadState('load')
    const requestAfterResponse = await readRequest(page, consultationType)
    return {
      before,
      referenceSorts,
      request,
      responsePage,
      after,
      requestAfterResponse
    }
  } finally {
    await world.consulteeContext?.close()
  }
}

// Every row on the Open list is open: its status still needs attention, it has
// not closed, and its closing date shows the countdown its days left call for.
function expectOnlyOpenRows(rows, today) {
  for (const row of rows) {
    const reference = row.Reference.lines[0]
    expect(OPEN_STATUSES, reference).toContain(row.Status.lines[0])
    const closing = closingDay(row)
    if (closing === null) {
      continue
    }
    expect(closing, `${reference} has closed`).toBeGreaterThanOrEqual(today)
    const { countdown, colour, bold } = row['Closing date']
    expect({ countdown, colour, bold }, reference).toEqual(
      expectedCountdown(row.Type.lines[0], closing - today)
    )
  }
}

function expectSortedByClosingDate(rows) {
  const closingDays = rows.map((row) => closingDay(row) ?? Infinity)
  expect(closingDays).toEqual([...closingDays].sort((a, b) => a - b))
}

function expectOurRow(row, { projectName, reference, type, status, today }) {
  const lines = Object.fromEntries(
    Object.entries(row).map(([column, cell]) => [column, cell.lines])
  )
  expect(lines).toEqual(
    expect.objectContaining({
      'Application name': [projectName],
      Reference: [reference],
      Type: [type],
      Status: [status],
      Received: [todayInLondon()],
      'Assigned to': ['-']
    })
  )
  // The site is in at least one marine plan area, listed alphabetically one
  // per line.
  const areas = row['Marine plan area'].lines
  expect(areas.length).toBeGreaterThan(0)
  expect(areas).not.toContain('-')
  expect(areas).toEqual([...areas].sort(byText))
  // The closing date is the received date plus the days to respond.
  expect(closingDay(row) - today).toBe(DAYS_TO_RESPOND)
  const { countdown, colour, bold } = row['Closing date']
  expect({ countdown, colour, bold }).toEqual({
    countdown: null,
    colour: null,
    bold: false
  })
}

Then(
  /^the consultee's Open consultations listed the (request for advice|application notification) as "([^"]+)" with its closing date, sorted by closing date and re-sortable by column, and no longer listed it once they had responded$/,
  function (consultationType, statusBeforeResponding) {
    const {
      before,
      referenceSorts,
      request,
      responsePage,
      after,
      requestAfterResponse
    } = this.data.consultation.consultee
    const { type, path, heading } = CONSULTATION_TYPES[consultationType]
    const { projectName, applicationReference } = this.data
    const today = dayNumber(todayInLondon())

    expect(before.heading).toBe('Consultations')
    expect(before.headerLinks).toEqual([
      'Consultations',
      'Defra account',
      'Sign out'
    ])
    expect(before.currentHeaderLink).toBe('Consultations')
    expect(before.phaseBannerShown).toBe(true)
    expect(before.organisationShown).toBe(true)
    expect(before.openTab).toBe(`Open (${before.rows.length})`)
    expect(before.openTabCurrent).toBe('page')
    expect(before.headings).toEqual(
      OPEN_COLUMNS.map((text) => ({
        text,
        sortable: text !== 'Assigned to',
        sort:
          text === 'Assigned to'
            ? null
            : text === 'Closing date'
              ? 'ascending'
              : 'none'
      }))
    )
    expectOnlyOpenRows(before.rows, today)
    expectSortedByClosingDate(before.rows)
    expect(before.row).toHaveLength(1)
    expectOurRow(before.row[0], {
      projectName,
      reference: applicationReference,
      type,
      status: statusBeforeResponding,
      today
    })

    const ascending = [...referenceSorts[0].references].sort(byText)
    expect(referenceSorts).toEqual([
      { sort: 'ascending', references: ascending },
      { sort: 'descending', references: [...ascending].reverse() }
    ])

    expect(request).toEqual({
      path: expect.stringMatching(path),
      caption: projectName,
      heading,
      backHref: '/consultations',
      respondActions: 1,
      response: null
    })
    expect(responsePage).toEqual({
      caption: projectName,
      heading: 'Your response'
    })

    expect(after.row).toEqual([])
    expect(after.openTab).toBe(`Open (${after.rows.length})`)
    expect(requestAfterResponse).toEqual({
      ...request,
      respondActions: 0,
      response: CONSULTEE_RESPONSE
    })
  }
)
