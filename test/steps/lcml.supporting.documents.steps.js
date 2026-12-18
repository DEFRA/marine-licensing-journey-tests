import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import LcmlSupportingDocumentsPage, {
  MARINE_PLAN_POLICIES_PATH,
  SUPPORTING_DOCUMENTS_REVIEW_PATH,
  SUPPORTING_DOCUMENTS_TASK
} from '../pages/lcml.supporting.documents.page.js'
import {
  completeManualCircleApp,
  ensureReadyForReviewAndSend,
  openPublicViewDetailsAsExternalUser,
  openViewDetailsFromDashboard
} from '../support/lcml-helpers.js'

const CONSIDERATION =
  'We have considered this policy in full; the attached report sets out the survey results behind it.'
const DOCUMENTS = [
  'test/resources/test.pdf',
  'test/resources/replacement-drawing.pdf'
]
const FIRST_TYPE = 'Ecological Assessment'
const CHANGED_TYPE = 'Fisheries Assessment'
const LOCATION = 'Section 4.2'
const CHANGED_LOCATION = 'Appendix B'
const SECTION = 'Supporting documents'
const SUPPORTING_DOCUMENT_UPLOAD_PATH =
  '/marine-licence/marine-plan-policy/supporting-document-upload'

// Entries read "file – location" or "Policy title (CODE) – location". The
// frontend integration tests own the exact separator, so either a hyphen or an
// en dash is accepted here and only the parts are compared.
const SEPARATOR = ' [-–] '
const fileAndLocation = (entry) =>
  entry.match(new RegExp(`^(.+?)${SEPARATOR}(.+)$`))?.slice(1)
const codeAndLocation = (entry) =>
  entry.match(new RegExp(`\\(([^)]+)\\)${SEPARATOR}(.+)$`))?.slice(1)
const fileEntries = (entries) => entries?.map(fileAndLocation) ?? null

async function policyListState(documents) {
  await documents.openPolicyList()
  const sectionShown = (await documents.page.locator('main h2').allInnerTexts())
    .map((heading) => heading.trim())
    .includes(SECTION)
  return {
    sectionShown,
    task: sectionShown ? await documents.supportingDocumentsTask() : null
  }
}

const pathOf = (page) => new URL(page.url()).pathname

async function uploadAndLink(documents, file, codes, location = LOCATION) {
  const taskOpened = await documents.openUploadTask()
  await documents.uploadAndWaitForDocumentType(file)
  await documents.selectDocumentType(FIRST_TYPE)
  await documents.continue()
  for (const code of codes) {
    await documents.policyCheckbox(code).check()
    await (await documents.locationFor(code)).fill(location)
  }
  await documents.continue('Save and continue')
  const review = {
    path: pathOf(documents.page),
    cards: await documents.reviewCards(),
    outstanding: await documents.outstandingPoliciesInset()
  }
  await documents.continueFromReview()
  return { taskOpened, review, afterContinue: pathOf(documents.page) }
}

async function changeFirstDocument(documents, [first, second]) {
  const taskOpened = await documents.openSupportingDocumentsTask()
  const cardsWhenReopened = await documents.reviewCards()
  const outstandingWhenReopened = await documents.outstandingPoliciesInset()

  await documents.changeOnReview(1, 'Type')
  const type = {
    selected: await documents.selectedDocumentType(),
    cancelLinks: await documents.cancelLinkCount()
  }
  await documents.selectDocumentType(CHANGED_TYPE)
  await documents.continue('Save and continue')
  type.returnedTo = pathOf(documents.page)

  await documents.changeOnReview(1, 'Policies')
  const policies = {
    ticked: [
      await documents.policyCheckbox(first).isChecked(),
      await documents.policyCheckbox(second).isChecked()
    ],
    location: await (await documents.locationFor(first)).inputValue(),
    cancelLinks: await documents.cancelLinkCount()
  }
  await documents.policyCheckbox(second).check()
  await (await documents.locationFor(second)).fill(CHANGED_LOCATION)
  await documents.continue('Save and continue')
  policies.returnedTo = pathOf(documents.page)

  return {
    taskOpened,
    cardsWhenReopened,
    outstandingWhenReopened,
    type,
    policies,
    cardsAfterChange: await documents.reviewCards()
  }
}

When(
  "the user completes every policy consideration, {int} of which refer to a document, uploads a supporting document for each of those policies, then changes the first document's type and policies",
  { timeout: 400_000 },
  async function (count) {
    const documents = new LcmlSupportingDocumentsPage(this.page)
    const states = [await policyListState(documents)]
    const codes = await documents.policyCodes()
    expect(codes.length).toBeGreaterThan(count)
    const referring = codes.slice(0, count)

    await documents.openPolicy(referring[0])
    const tickedAtFirst = await documents.refersToDocument.isChecked()
    await documents.saveConsideration(CONSIDERATION, true)
    states.push(await policyListState(documents))

    for (const code of codes.slice(1)) {
      await documents.openPolicyList()
      await documents.openPolicy(code)
      await documents.saveConsideration(CONSIDERATION, referring.includes(code))
    }
    states.push(await policyListState(documents))

    await documents.openPolicy(referring[0])
    const tickedWhenReopened = await documents.refersToDocument.isChecked()

    const uploads = []
    for (const [index, code] of referring.entries()) {
      await documents.openPolicyList()
      uploads.push(
        await uploadAndLink(documents, DOCUMENTS[index % DOCUMENTS.length], [
          code
        ])
      )
      states.push(await policyListState(documents))
    }

    const changes = await changeFirstDocument(documents, referring)

    const [
      beforeAny,
      firstReferring,
      allCompleted,
      firstUploaded,
      secondUploaded
    ] = states
    this.data.supportingDocuments = {
      referring,
      tickedAtFirst,
      tickedWhenReopened,
      uploads,
      changes,
      listStates: {
        beforeAny,
        firstReferring,
        allCompleted,
        firstUploaded,
        secondUploaded
      }
    }
  }
)

function stillNeededFor(codes) {
  if (!codes.length) {
    return ''
  }
  const list = new Intl.ListFormat('en-GB', { type: 'conjunction' })
  return `Still needed for ${list.format([...codes].sort())}`
}

const listOf = (codes) =>
  new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(
    [...codes].sort()
  )

const stillNeedToAdd = (codes) =>
  `You still need to add a document for ${listOf(codes)}, or link one you've already uploaded.`

function expectCard(card, { file, type, links }) {
  expect(card.title).toBe(file)
  expect(card.type).toBe(type)
  expect(card.policies).toHaveLength(links.length)
  for (const [index, link] of links.entries()) {
    expect(codeAndLocation(card.policies[index])).toEqual(link)
  }
}

const fileName = (index) => DOCUMENTS[index].split('/').pop()

Then(
  'the {string} section appears once a policy consideration refers to a document, with the {string} task {string} for that policy, and stays {string} for both policies once every policy consideration is completed',
  function (section, task, status, allCompletedStatus) {
    const { listStates, referring } = this.data.supportingDocuments
    expect(section).toBe(SECTION)
    expect(task).toBe(SUPPORTING_DOCUMENTS_TASK)
    expect(listStates.beforeAny.sectionShown).toBe(false)
    expect(listStates.firstReferring).toEqual({
      sectionShown: true,
      task: { status, hint: stillNeededFor([referring[0]]) }
    })
    expect(listStates.allCompleted.task).toEqual({
      status: allCompletedStatus,
      hint: stillNeededFor(referring)
    })
  }
)

Then(
  'the {string} checkbox is unticked on a new policy and stays ticked when the saved policy is opened again',
  async function (label) {
    const { tickedAtFirst, tickedWhenReopened, referring } =
      this.data.supportingDocuments
    expect(tickedAtFirst).toBe(false)
    expect(tickedWhenReopened).toBe(true)
    const documents = new LcmlSupportingDocumentsPage(this.page)
    await documents.openPolicyList()
    await documents.openPolicy(referring[0])
    await expect(this.page.getByText(label, { exact: true })).toBeVisible()
  }
)

Then(
  'after the first document is linked, the {string} page shows it with its type and policy and says a document is still needed for the second policy, Continue returns to the policy list, and the task is {string} for the second policy',
  function (heading, status) {
    const { uploads, listStates, referring } = this.data.supportingDocuments
    const [first] = uploads
    expect(heading).toBe(SECTION)
    expect(first.review.path).toBe(SUPPORTING_DOCUMENTS_REVIEW_PATH)
    expect(first.review.outstanding).toBe(stillNeedToAdd([referring[1]]))
    expect(first.review.cards).toHaveLength(1)
    expectCard(first.review.cards[0], {
      file: fileName(0),
      type: FIRST_TYPE,
      links: [[referring[0], LOCATION]]
    })
    expect(first.afterContinue).toBe(MARINE_PLAN_POLICIES_PATH)
    expect(listStates.firstUploaded.task).toEqual({
      status,
      hint: stillNeededFor([referring[1]])
    })
  }
)

Then(
  'after the second document is linked, selecting the task again shows the {string} page with both documents and no document still needed, and the task is {string}',
  function (heading, status) {
    const { uploads, changes, listStates, referring } =
      this.data.supportingDocuments
    expect(heading).toBe(SECTION)
    expect(uploads[1].taskOpened).toBe(SUPPORTING_DOCUMENTS_REVIEW_PATH)
    expect(uploads[1].review.outstanding).toBeNull()
    expect(changes.taskOpened).toBe(SUPPORTING_DOCUMENTS_REVIEW_PATH)
    expect(changes.outstandingWhenReopened).toBeNull()
    expect(changes.cardsWhenReopened).toHaveLength(2)
    for (const [index, code] of referring.entries()) {
      expectCard(changes.cardsWhenReopened[index], {
        file: fileName(index),
        type: FIRST_TYPE,
        links: [[code, LOCATION]]
      })
    }
    expect(listStates.secondUploaded.task).toEqual({ status, hint: '' })
  }
)

Then(
  "changing the first document's type and policies from the {string} page shows the saved answers, has no Cancel link, and returns to the page with the new answers",
  function (heading) {
    const { changes, referring } = this.data.supportingDocuments
    const [first, second] = referring
    expect(heading).toBe(SECTION)
    expect(changes.type).toEqual({
      selected: [FIRST_TYPE],
      cancelLinks: 0,
      returnedTo: SUPPORTING_DOCUMENTS_REVIEW_PATH
    })
    expect(changes.policies).toEqual({
      ticked: [true, false],
      location: LOCATION,
      cancelLinks: 0,
      returnedTo: SUPPORTING_DOCUMENTS_REVIEW_PATH
    })
    const links = [
      [first, LOCATION],
      [second, CHANGED_LOCATION]
    ].sort(([a], [b]) => a.localeCompare(b))
    expectCard(changes.cardsAfterChange[0], {
      file: fileName(0),
      type: CHANGED_TYPE,
      links
    })
  }
)

const WRONG_FILE_TYPE = 'test/resources/site-notice-close-up.png'

async function startUploadForReferringPolicy(world) {
  const documents = new LcmlSupportingDocumentsPage(world.page)
  await documents.openPolicyList()
  const [code] = await documents.policyCodes()
  await documents.openPolicy(code)
  await documents.saveConsideration(CONSIDERATION, true)
  await documents.openUploadTask()
  return documents
}

When(
  'a policy consideration refers to a document and the user uploads a PNG image as the supporting document',
  { timeout: 300_000 },
  async function () {
    const documents = await startUploadForReferringPolicy(this)
    await documents.uploadExpectingRejection(WRONG_FILE_TYPE)
    this.data.supportingDocuments = {
      rejection: {
        heading: await documents.heading.innerText(),
        path: new URL(documents.page.url()).pathname,
        errors: await documents.errors()
      },
      listAfter: await policyListState(documents)
    }
  }
)

Then('the {string} page showed the error {string}', function (heading, error) {
  const { rejection } = this.data.supportingDocuments
  expect(rejection.path).toBe(SUPPORTING_DOCUMENT_UPLOAD_PATH)
  expect(rejection.heading).toContain(heading)
  expect(rejection.errors).toEqual([error])
})

Then('the {string} task is still {string}', function (task, status) {
  const { listAfter } = this.data.supportingDocuments
  expect(task).toBe(SUPPORTING_DOCUMENTS_TASK)
  expect(listAfter.task.status).toBe(status)
})

const DELETE_HEADING = 'Are you sure you want to delete this document?'

async function linkedDocumentsOn(documents, codes) {
  const linked = {}
  for (const code of codes) {
    await documents.openPolicyList()
    await documents.openPolicy(code)
    linked[code] = await documents.documentsLinkedToPolicy()
  }
  return linked
}

async function reviewState(documents) {
  return {
    path: pathOf(documents.page),
    cards: await documents.reviewCards()
  }
}

When(
  'two policy considerations refer to a document, the user uploads a document for each, then deletes both from the {string} page, cancelling the first delete once',
  { timeout: 400_000 },
  async function (heading) {
    expect(heading).toBe(SECTION)
    const documents = new LcmlSupportingDocumentsPage(this.page)
    await documents.openPolicyList()
    const referring = (await documents.policyCodes()).slice(0, 2)
    for (const code of referring) {
      await documents.openPolicyList()
      await documents.openPolicy(code)
      await documents.saveConsideration(CONSIDERATION, true)
    }
    await documents.openPolicyList()
    await uploadAndLink(documents, DOCUMENTS[0], referring)
    await uploadAndLink(
      documents,
      DOCUMENTS[1],
      [referring[1]],
      CHANGED_LOCATION
    )
    const linkedBeforeDelete = await linkedDocumentsOn(documents, referring)

    await documents.openPolicyList()
    await documents.openSupportingDocumentsTask()
    const beforeDelete = await documents.reviewCards()
    await documents.deleteOnReview(1)
    const deletePage = await documents.deletePage()
    await documents.cancel()
    const afterCancel = await reviewState(documents)

    await documents.deleteOnReview(1)
    await documents.confirmDelete()
    const afterFirstDelete = await reviewState(documents)
    const listAfterFirstDelete = await policyListState(documents)
    const linkedAfterFirstDelete = await linkedDocumentsOn(documents, referring)

    await documents.openPolicyList()
    await documents.openSupportingDocumentsTask()
    await documents.deleteOnReview(1)
    await documents.confirmDelete()
    const afterLastDelete = pathOf(this.page)
    const listAfterLastDelete = await policyListState(documents)

    this.data.supportingDocuments = {
      referring,
      beforeDelete,
      deletePage,
      afterCancel,
      afterFirstDelete,
      listAfterFirstDelete,
      afterLastDelete,
      listAfterLastDelete,
      linkedBeforeDelete,
      linkedAfterFirstDelete
    }
  }
)

Then(
  'each policy page listed the documents linked to it with where the information is, and stopped listing a document once it was deleted',
  function () {
    const { linkedBeforeDelete, linkedAfterFirstDelete, referring } =
      this.data.supportingDocuments
    const [first, second] = referring
    expect(fileEntries(linkedBeforeDelete[first])).toEqual([
      [fileName(0), LOCATION]
    ])
    expect(fileEntries(linkedBeforeDelete[second])).toEqual([
      [fileName(0), LOCATION],
      [fileName(1), CHANGED_LOCATION]
    ])
    expect(linkedAfterFirstDelete[first]).toBeNull()
    expect(fileEntries(linkedAfterFirstDelete[second])).toEqual([
      [fileName(1), CHANGED_LOCATION]
    ])
  }
)

Then(
  'the delete page showed the document name and the policies it supports',
  function () {
    const { deletePage, referring } = this.data.supportingDocuments
    expect(deletePage).toEqual({
      path: expect.stringMatching(/delete-supporting-document\//),
      heading: DELETE_HEADING,
      fileName: fileName(0),
      supports: [`It will no longer support ${listOf(referring)}`]
    })
  }
)

Then(
  'Cancel on the delete page returned to the {string} page with nothing changed',
  function (heading) {
    const { afterCancel, beforeDelete } = this.data.supportingDocuments
    expect(heading).toBe(SECTION)
    expect(afterCancel.path).toBe(SUPPORTING_DOCUMENTS_REVIEW_PATH)
    expect(beforeDelete).toHaveLength(2)
    expect(afterCancel.cards).toEqual(beforeDelete)
  }
)

Then(
  'after the first delete the {string} page no longer shows it, and the task is {string} for the policy only it supported',
  function (heading, status) {
    const { afterFirstDelete, listAfterFirstDelete, referring } =
      this.data.supportingDocuments
    expect(heading).toBe(SECTION)
    expect(afterFirstDelete.path).toBe(SUPPORTING_DOCUMENTS_REVIEW_PATH)
    expect(afterFirstDelete.cards.map((card) => card.title)).toEqual([
      fileName(1)
    ])
    expect(listAfterFirstDelete.task).toEqual({
      status,
      hint: stillNeededFor([referring[0]])
    })
  }
)

Then(
  'after the last delete the user is on the policy list, and the task is {string} for both policies',
  function (status) {
    const { afterLastDelete, listAfterLastDelete, referring } =
      this.data.supportingDocuments
    expect(afterLastDelete).toBe(MARINE_PLAN_POLICIES_PATH)
    expect(listAfterLastDelete.task).toEqual({
      status,
      hint: stillNeededFor(referring)
    })
  }
)

When(
  'a policy consideration refers to a document and the user uploads a document but cancels on the {string} page, then uploads another and cancels on the {string} page',
  { timeout: 300_000 },
  async function (typePage, policiesPage) {
    expect([typePage, policiesPage]).toEqual([
      'Supporting document type',
      'Document policies'
    ])
    const documents = new LcmlSupportingDocumentsPage(this.page)
    const [code] = await policyCodesFromList(documents)
    await documents.openPolicy(code)
    await documents.saveConsideration(CONSIDERATION, true)

    await documents.openUploadTask()
    await documents.uploadAndWaitForDocumentType(DOCUMENTS[0])
    await documents.cancel()
    const afterTypeCancel = pathOf(this.page)

    await documents.openUploadTask()
    await documents.uploadAndWaitForDocumentType(DOCUMENTS[1])
    await documents.selectDocumentType(FIRST_TYPE)
    await documents.continue()
    await documents.policyCheckbox(code).check()
    await (await documents.locationFor(code)).fill(LOCATION)
    await documents.cancel()
    const afterPoliciesCancel = pathOf(this.page)

    const listAfter = await policyListState(documents)
    const taskOpens = await documents.openSupportingDocumentsTask()
    this.data.supportingDocuments = {
      afterTypeCancel,
      afterPoliciesCancel,
      listAfter,
      taskOpens
    }
  }
)

async function policyCodesFromList(documents) {
  await documents.openPolicyList()
  return documents.policyCodes()
}

Then(
  'selecting the task opens the {string} page, not the {string} page',
  function (uploadHeading, reviewHeading) {
    const { afterTypeCancel, afterPoliciesCancel, taskOpens } =
      this.data.supportingDocuments
    expect([uploadHeading, reviewHeading]).toEqual([
      'Upload a supporting document',
      SECTION
    ])
    expect([afterTypeCancel, afterPoliciesCancel]).toEqual([
      MARINE_PLAN_POLICIES_PATH,
      MARINE_PLAN_POLICIES_PATH
    ])
    expect(taskOpens).toBe(SUPPORTING_DOCUMENT_UPLOAD_PATH)
  }
)

// The review page lists a document's policies in the app's own order, which is
// not code order (E-MPA-1 can come before E-CAB-1), so compare them in any order.
function expectDocumentCard(card, { file, codes }) {
  expect(card.title).toBe(file)
  expect(card.type).toBe(FIRST_TYPE)
  const links = card.policies.map(codeAndLocation)
  expect(links.sort()).toEqual(codes.map((code) => [code, LOCATION]).sort())
}

async function untickRefersToDocument(documents, code) {
  await documents.openPolicyList()
  await documents.openPolicy(code)
  await documents.saveConsideration(CONSIDERATION, false)
  return pathOf(documents.page)
}

async function reviewCardsFromTask(documents) {
  await documents.openSupportingDocumentsTask()
  return documents.reviewCards()
}

When(
  'four policy considerations refer to a document, the user links one document to the second, third and fourth policies and another to the third only, then unticks the checkbox on the first three policies, cancelling the confirmation once',
  { timeout: 500_000 },
  async function () {
    const documents = new LcmlSupportingDocumentsPage(this.page)
    const codes = await policyCodesFromList(documents)
    expect(codes.length).toBeGreaterThanOrEqual(4)
    const [none, shared, orphaned, kept] = codes
    for (const code of [none, shared, orphaned, kept]) {
      await documents.openPolicyList()
      await documents.openPolicy(code)
      await documents.saveConsideration(CONSIDERATION, true)
    }
    await documents.openPolicyList()
    await uploadAndLink(documents, DOCUMENTS[0], [shared, orphaned, kept])
    await uploadAndLink(documents, DOCUMENTS[1], [orphaned])
    const listBefore = await policyListState(documents)

    const noDocuments = {
      returnedTo: await untickRefersToDocument(documents, none),
      list: await policyListState(documents)
    }

    const sharedOnly = {
      returnedTo: await untickRefersToDocument(documents, shared),
      cards: await reviewCardsFromTask(documents)
    }

    await documents.openPolicyList()
    await documents.openPolicy(orphaned)
    const policyTitle = (await documents.heading.innerText()).trim()
    await documents.saveConsideration(CONSIDERATION, false)
    const confirmation = await documents.unlinkPage()
    await documents.cancel()
    const afterCancel = {
      path: pathOf(this.page),
      ticked: await documents.refersToDocument.isChecked()
    }

    await documents.saveConsideration(CONSIDERATION, false)
    await documents.continueAndDelete()
    const afterDelete = {
      returnedTo: pathOf(this.page),
      list: await policyListState(documents),
      cards: await reviewCardsFromTask(documents)
    }

    this.data.supportingDocuments = {
      codes: { none, shared, orphaned, kept },
      listBefore,
      noDocuments,
      sharedOnly,
      policyTitle,
      confirmation,
      afterCancel,
      afterDelete
    }
  }
)

Then(
  'unticking the first policy, which had no documents, returned to the policy list and the {string} task became {string}',
  function (task, status) {
    const { codes, listBefore, noDocuments } = this.data.supportingDocuments
    expect(task).toBe(SUPPORTING_DOCUMENTS_TASK)
    expect(listBefore.task).toEqual({
      status: 'In progress',
      hint: stillNeededFor([codes.none])
    })
    expect(noDocuments.returnedTo).toBe(MARINE_PLAN_POLICIES_PATH)
    expect(noDocuments.list.task).toEqual({ status, hint: '' })
  }
)

Then(
  'unticking the second policy, whose document supports other policies too, returned to the policy list without a confirmation page and removed only its link',
  function () {
    const { codes, sharedOnly } = this.data.supportingDocuments
    expect(sharedOnly.returnedTo).toBe(MARINE_PLAN_POLICIES_PATH)
    expect(sharedOnly.cards).toHaveLength(2)
    expectDocumentCard(sharedOnly.cards[0], {
      file: fileName(0),
      codes: [codes.orphaned, codes.kept]
    })
    expectDocumentCard(sharedOnly.cards[1], {
      file: fileName(1),
      codes: [codes.orphaned]
    })
  }
)

Then(
  'unticking the third policy showed the {string} page naming the policy and listing only the document no other policy uses',
  function (heading) {
    const { codes, policyTitle, confirmation } = this.data.supportingDocuments
    expect(policyTitle).toContain(`(${codes.orphaned})`)
    expect(confirmation).toEqual({
      path: `/marine-licence/marine-plan-policy/delete-supporting-documents/${codes.orphaned}`,
      heading,
      body: `Documents that only support ${policyTitle} will be deleted.`,
      fileNames: [fileName(1)]
    })
  }
)

Then(
  "Cancel on that page returned to the third policy's response page with the checkbox still ticked",
  function () {
    const { codes, afterCancel } = this.data.supportingDocuments
    expect(afterCancel).toEqual({
      path: `/marine-licence/marine-plan-policy/${codes.orphaned}`,
      ticked: true
    })
  }
)

Then(
  "{string} returned to the policy list, deleted that document and removed the third policy's link, leaving the shared document supporting only the fourth policy",
  function (button) {
    const { codes, afterDelete } = this.data.supportingDocuments
    expect(button).toBe('Continue and delete')
    expect(afterDelete.returnedTo).toBe(MARINE_PLAN_POLICIES_PATH)
    expect(afterDelete.list.task).toEqual({ status: 'Completed', hint: '' })
    expect(afterDelete.cards).toHaveLength(1)
    expectDocumentCard(afterDelete.cards[0], {
      file: fileName(0),
      codes: [codes.kept]
    })
  }
)

const CHECK_YOUR_ANSWERS_PATH = '/marine-licence/check-your-answers'
const DOCUMENT_CARD_PREFIX = 'Supporting document'

async function supportingDocumentsShown(documents) {
  return {
    path: pathOf(documents.page),
    onPolicies: await documents.policySupportingDocuments(),
    cards: await documents.documentCards()
  }
}

async function finishPolicies(documents) {
  const page = documents.page
  await documents.openPolicyList()
  await page
    .locator(
      'main button:has-text("Continue"), main a.govuk-button:has-text("Continue")'
    )
    .first()
    .click()
  await page.waitForURL(/marine-licence\/task-list/, { timeout: 30_000 })
  await ensureReadyForReviewAndSend(page)
}

async function finishPoliciesAndCheckAnswers(documents) {
  const page = documents.page
  await finishPolicies(documents)
  await page.locator('#review-and-send').click()
  await page.waitForURL(/marine-licence\/check-your-answers/, {
    timeout: 30_000
  })
  await page.waitForLoadState('load')
}

async function sendFromCheckYourAnswers(world) {
  const page = world.page
  await page.locator('main button:has-text("Continue")').click()
  await page.waitForLoadState('load')
  await page.locator('button:has-text("Confirm and send information")').click()
  await page.waitForLoadState('load')
  await expect(page.locator('.govuk-panel__title')).toBeVisible({
    timeout: 30_000
  })
  world.data.applicationReference = (
    await page.locator('.govuk-panel__body strong').textContent()
  ).trim()
}

When(
  'the user completes every policy consideration, links one document to the first two policies and another to the second only, checks the supporting documents on Check your answers and sends the application',
  { timeout: 500_000 },
  async function () {
    const documents = new LcmlSupportingDocumentsPage(this.page)
    const codes = await policyCodesFromList(documents)
    expect(codes.length).toBeGreaterThan(2)
    const [shared, both] = codes
    for (const code of codes) {
      await documents.openPolicyList()
      await documents.openPolicy(code)
      await documents.saveConsideration(
        CONSIDERATION,
        [shared, both].includes(code)
      )
    }
    await documents.openPolicyList()
    await uploadAndLink(documents, DOCUMENTS[0], [shared, both])
    await uploadAndLink(documents, DOCUMENTS[1], [both], CHANGED_LOCATION)

    await finishPoliciesAndCheckAnswers(documents)
    const checkYourAnswers = await supportingDocumentsShown(documents)
    await documents.page
      .locator('#document-card-1 .govuk-summary-card__actions')
      .getByRole('link', { name: /Change/ })
      .click()
    await documents.page.waitForLoadState('load')
    const changeOpened = {
      path: pathOf(this.page),
      cards: await documents.reviewCards()
    }
    await documents.continueFromReview()
    const afterContinue = pathOf(this.page)

    await sendFromCheckYourAnswers(this)
    await openViewDetailsFromDashboard(this)
    const viewDetails = await supportingDocumentsShown(documents)
    await openPublicViewDetailsAsExternalUser(this)
    const publicViewDetails = await supportingDocumentsShown(documents)

    this.data.supportingDocuments = {
      codes: { shared, both, others: codes.slice(2) },
      checkYourAnswers,
      changeOpened,
      afterContinue,
      viewDetails,
      publicViewDetails
    }
  }
)

function expectPolicyDocuments(onPolicies, { shared, both, others }) {
  const listed = (code) => fileEntries(onPolicies[code] ?? []).sort()
  expect(listed(shared)).toEqual([[fileName(0), LOCATION]])
  expect(listed(both)).toEqual(
    [
      [fileName(0), LOCATION],
      [fileName(1), CHANGED_LOCATION]
    ].sort()
  )
  for (const code of others) {
    expect(onPolicies[code], `${code} lists no supporting documents`).toBeNull()
  }
}

// Card order and exact wording are left to the frontend integration tests;
// this checks each uploaded document reached its card with its policy links.
function expectDocumentCards(cards, { shared, both }) {
  expect(cards).toHaveLength(2)
  const linked = (card) => card.policies.map(codeAndLocation)
  expect(
    cards.map(({ title, type }) => ({ title: fileAndLocation(title), type }))
  ).toEqual([
    { title: [DOCUMENT_CARD_PREFIX, fileName(0)], type: FIRST_TYPE },
    { title: [DOCUMENT_CARD_PREFIX, fileName(1)], type: FIRST_TYPE }
  ])
  expect(linked(cards[0]).sort()).toEqual(
    [
      [shared, LOCATION],
      [both, LOCATION]
    ].sort()
  )
  expect(linked(cards[1])).toEqual([[both, CHANGED_LOCATION]])
}

Then(
  'each marine plan policy on Check your answers lists the supporting documents linked to it and where the information is, and a policy with no documents lists none',
  function () {
    const { codes, checkYourAnswers } = this.data.supportingDocuments
    expect(checkYourAnswers.path).toBe(CHECK_YOUR_ANSWERS_PATH)
    expectPolicyDocuments(checkYourAnswers.onPolicies, codes)
  }
)

Then(
  'Check your answers shows a {string} card for each document, with its type and policies and one Change link',
  function (prefix) {
    const { codes, checkYourAnswers } = this.data.supportingDocuments
    expect(prefix).toBe(DOCUMENT_CARD_PREFIX)
    expectDocumentCards(checkYourAnswers.cards, codes)
    for (const card of checkYourAnswers.cards) {
      expect(card.links).toEqual([
        {
          text: expect.stringMatching(/^Change/),
          href: SUPPORTING_DOCUMENTS_REVIEW_PATH,
          onCard: true
        }
      ])
    }
  }
)

Then(
  'that Change link opens the {string} page with both documents, and Continue returns to Check your answers',
  function (heading) {
    const { changeOpened, afterContinue } = this.data.supportingDocuments
    expect(heading).toBe(SECTION)
    expect(changeOpened.path).toBe(SUPPORTING_DOCUMENTS_REVIEW_PATH)
    expect(changeOpened.cards.map((card) => card.title)).toEqual([
      fileName(0),
      fileName(1)
    ])
    expect(afterContinue).toBe(CHECK_YOUR_ANSWERS_PATH)
  }
)

Then(
  'View details shows the same supporting documents on the policies and in the document cards, with no Change links',
  function () {
    const { codes, viewDetails } = this.data.supportingDocuments
    expect(viewDetails.path).toMatch(/^\/marine-licence\/view-details\//)
    expectPolicyDocuments(viewDetails.onPolicies, codes)
    expectDocumentCards(viewDetails.cards, codes)
    expect(viewDetails.cards.flatMap((card) => card.links)).toEqual([])
  }
)

Then('the public View details page shows no supporting documents', function () {
  const { publicViewDetails } = this.data.supportingDocuments
  expect(publicViewDetails.path).toMatch(
    /^\/marine-licence\/view-public-details\//
  )
  expect(Object.keys(publicViewDetails.onPolicies).length).toBeGreaterThan(0)
  expect(Object.values(publicViewDetails.onPolicies).filter(Boolean)).toEqual(
    []
  )
  expect(publicViewDetails.cards).toEqual([])
})

Given(
  'an organisation user has completed a marine licence ready to review, with a supporting document linked to the first policy',
  { timeout: 400_000 },
  async function () {
    await completeManualCircleApp(this)
    await this.page.waitForURL(/marine-licence\/task-list/, {
      timeout: 60_000
    })
    const documents = new LcmlSupportingDocumentsPage(this.page)
    const codes = await policyCodesFromList(documents)
    const [first] = codes
    for (const code of codes) {
      await documents.openPolicyList()
      await documents.openPolicy(code)
      await documents.saveConsideration(CONSIDERATION, code === first)
    }
    await documents.openPolicyList()
    await uploadAndLink(documents, DOCUMENTS[0], [first])
    await finishPolicies(documents)
    this.data.supportingDocuments = { first }
  }
)

Then(
  'the first policy, which the re-query kept, still refers to the supporting document and is still linked to it',
  async function () {
    const { first } = this.data.supportingDocuments
    const documents = new LcmlSupportingDocumentsPage(this.page)
    const list = await policyListState(documents)
    expect(list.task).toEqual({ status: 'Completed', hint: '' })
    await documents.openPolicy(first)
    expect(await documents.refersToDocument.isChecked()).toBe(true)
    expect(fileEntries(await documents.documentsLinkedToPolicy())).toEqual([
      [fileName(0), LOCATION]
    ])
  }
)
