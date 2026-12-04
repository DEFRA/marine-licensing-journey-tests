import { When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import LcmlPublicRegisterPage, {
  CHECK_ANSWERS_PATH,
  COMMERCIAL_CONFIDENTIALITY_PATH,
  NATIONAL_SECURITY_PATH,
  PUBLIC_REGISTER_TASK
} from '../pages/lcml.public.register.page.js'
import {
  completeMarinePlanPolicies,
  ensureReadyForReviewAndSend,
  openViewDetailsFromDashboard
} from '../support/lcml-helpers.js'

const WITHHOLD_QUESTION =
  'Do you want to ask us to withhold any information from the public register?'

async function openPublicRegisterTask(page) {
  await page
    .getByRole('link', { name: PUBLIC_REGISTER_TASK, exact: true })
    .first()
    .click()
  await page.waitForLoadState('load')
}

When(
  'the user opens the Information published on the public register task',
  async function () {
    await openPublicRegisterTask(this.page)
  }
)

const APPROVAL_QUESTION =
  'Do you have approval from the Secretary of State for Defence to withhold information for national security reasons?'
const WITHHELD_DETAILS =
  'Journey test: the mooring positions and berth layout should not be published.'
const NOT_SHOWN = 'not shown'

const pathOf = (page) => new URL(page.url()).pathname

When(
  'the user asks to withhold information for {string} with approval {string}, and continues from the review page',
  async function (reason, approval) {
    const publicRegister = new LcmlPublicRegisterPage(this.page)
    await openPublicRegisterTask(this.page)
    await publicRegister.completeAndSave(true, reason)
    const followUpHeading = await publicRegister.heading()

    if (publicRegister.isOnNationalSecurityPage()) {
      await publicRegister.answerNationalSecurity(approval, WITHHELD_DETAILS)
    } else {
      await publicRegister.saveCommercialConfidentialityDetails(
        WITHHELD_DETAILS
      )
    }

    const review = {
      path: pathOf(this.page),
      rows: await publicRegister.reviewRows()
    }
    await publicRegister.confirmCheckAnswers()
    await this.page.waitForURL(/marine-licence\/task-list/, {
      timeout: 30_000
    })

    this.data.withholding = { followUpHeading, review }
  }
)

Then(
  'the {string} page was shown after the withholding question',
  function (heading) {
    expect(this.data.withholding.followUpHeading).toBe(heading)
  }
)

Then(
  'the review page showed {string}, the approval {string} and the details row {string}',
  function (withholdAnswer, approvalAnswer, detailsRow) {
    const { review } = this.data.withholding
    const expected = [{ question: WITHHOLD_QUESTION, answer: withholdAnswer }]
    if (approvalAnswer !== NOT_SHOWN) {
      expected.push({ question: APPROVAL_QUESTION, answer: approvalAnswer })
    }
    if (detailsRow !== NOT_SHOWN) {
      expected.push({ question: detailsRow, answer: WITHHELD_DETAILS })
    }
    expect(review.path).toBe(CHECK_ANSWERS_PATH)
    expect(review.rows).toEqual(expected)
  }
)

Then(
  'selecting the task again shows the review page with the same answers',
  async function () {
    await openPublicRegisterTask(this.page)
    const publicRegister = new LcmlPublicRegisterPage(this.page)
    expect(pathOf(this.page)).toBe(CHECK_ANSWERS_PATH)
    expect(await publicRegister.reviewRows()).toEqual(
      this.data.withholding.review.rows
    )
  }
)

Then('the page asks {string}', async function (question) {
  await expect(
    this.page.locator(`xpath=//h2[normalize-space(text())="${question}"]`)
  ).toBeVisible({ timeout: 30_000 })
})

Then('the withholding reasons are hidden', async function () {
  await new LcmlPublicRegisterPage(this.page).expectReasonsNotVisible()
})

Then(
  'selecting {string} reveals the withholding reasons {string} and {string}',
  async function (answer, firstReason, secondReason) {
    const publicRegister = new LcmlPublicRegisterPage(this.page)
    await publicRegister.selectWithhold(answer === 'Yes')
    const labels = await publicRegister.withholdReasonRadios.evaluateAll(
      (radios) =>
        radios.map((radio) =>
          document.querySelector(`label[for="${radio.id}"]`).innerText.trim()
        )
    )
    expect(labels).toEqual([firstReason, secondReason])
    for (const label of labels) {
      await expect(publicRegister.withholdReason(label)).toBeVisible({
        timeout: 30_000
      })
    }
  }
)

Then(
  'selecting {string} hides the withholding reasons',
  async function (answer) {
    const publicRegister = new LcmlPublicRegisterPage(this.page)
    await publicRegister.selectWithhold(answer === 'Yes')
    await publicRegister.expectReasonsNotVisible()
  }
)

const QUESTION_PAGE_PATH =
  '/marine-licence/sharing-your-project-information-publicly'
const CHECK_YOUR_ANSWERS_PATH = '/marine-licence/check-your-answers'
const TASK_LIST_PATH = '/marine-licence/task-list'
const COMMERCIAL = 'Commercial or industrial confidentiality reasons'
const NATIONAL_SECURITY = 'National security reasons'
const DETAILS_QUESTION = 'What you want withheld and why'
const NATIONAL_SECURITY_DETAILS_QUESTION = 'What you want withheld'
const APPROVAL_NO_ON_REVIEW =
  'No – If you get approval later, you can come back and change your answer before you submit your application.'
const CHANGED_DETAILS =
  'Journey test: changed - the cable route should not be published.'
const NATIONAL_SECURITY_DETAILS =
  'Journey test: the cable landing point should not be published.'

const row = (question, answer) => ({ question, answer })

async function chooseWithholding(publicRegister, reason) {
  await publicRegister.completeAndSave(Boolean(reason), reason)
  await publicRegister.page.waitForLoadState('load')
}

async function reviewState(publicRegister) {
  return {
    path: pathOf(publicRegister.page),
    rows: await publicRegister.reviewRows()
  }
}

// --- ML-1675: the Change links for the follow-up answers ---

Then(
  /^changing the (withheld details|approval) answer from the review page shows the saved answers with no Cancel link, Back returns to the review page unchanged, and Save and continue returns to it with the new answer$/,
  async function (change) {
    const publicRegister = new LcmlPublicRegisterPage(this.page)
    const before = await publicRegister.reviewRows()
    const approved =
      before.find((r) => r.question === APPROVAL_QUESTION)?.answer === 'Yes'
    const changeRow =
      change === 'approval' ? APPROVAL_QUESTION : DETAILS_QUESTION

    const edit = async () => {
      if (change === 'approval' && approved) {
        await publicRegister.nationalSecurityApproval('No').check()
        return
      }
      if (change === 'approval') {
        await publicRegister.nationalSecurityApproval('Yes').check()
      }
      await this.page.locator('#reason').fill(CHANGED_DETAILS)
    }

    await publicRegister.changeOnReview(changeRow)
    const opened = await publicRegister.formState()
    await edit()
    await publicRegister.back()
    const afterBack = await reviewState(publicRegister)

    await publicRegister.changeOnReview(changeRow)
    await edit()
    await publicRegister.confirmCheckAnswers()
    const afterSave = await reviewState(publicRegister)

    const withholdRow = before.find((r) => r.question === WITHHOLD_QUESTION)
    let expectedOpened
    let expectedRows
    if (change === 'withheld details') {
      expectedOpened = {
        path: COMMERCIAL_CONFIDENTIALITY_PATH,
        selected: [],
        reason: WITHHELD_DETAILS
      }
      expectedRows = [withholdRow, row(DETAILS_QUESTION, CHANGED_DETAILS)]
    } else if (approved) {
      expectedOpened = {
        path: NATIONAL_SECURITY_PATH,
        selected: ['nationalSecurityApproval=yes'],
        reason: WITHHELD_DETAILS
      }
      expectedRows = [
        withholdRow,
        row(APPROVAL_QUESTION, APPROVAL_NO_ON_REVIEW)
      ]
    } else {
      expectedOpened = {
        path: NATIONAL_SECURITY_PATH,
        selected: ['nationalSecurityApproval=no'],
        reason: ''
      }
      expectedRows = [
        withholdRow,
        row(APPROVAL_QUESTION, 'Yes'),
        row(NATIONAL_SECURITY_DETAILS_QUESTION, CHANGED_DETAILS)
      ]
    }

    expect(opened).toEqual({ ...expectedOpened, cancelLinks: 0 })
    expect(afterBack).toEqual({ path: CHECK_ANSWERS_PATH, rows: before })
    expect(afterSave).toEqual({ path: CHECK_ANSWERS_PATH, rows: expectedRows })
  }
)

// --- ML-1675: changing the withholding question from the review page ---

When(
  'the user withholds information for commercial confidentiality, then changes the withholding question from the review page without changing it, to national security, back to commercial confidentiality and to "No", going back from each new reason\'s page once',
  { timeout: 300_000 },
  async function () {
    const publicRegister = new LcmlPublicRegisterPage(this.page)
    await openPublicRegisterTask(this.page)
    await chooseWithholding(publicRegister, COMMERCIAL)
    await publicRegister.saveCommercialConfidentialityDetails(WITHHELD_DETAILS)
    const original = await publicRegister.reviewRows()

    await publicRegister.changeOnReview(WITHHOLD_QUESTION)
    const questionOpened = await publicRegister.formState()
    await publicRegister.confirmCheckAnswers()
    const kept = await reviewState(publicRegister)

    const switchTo = async (reason, answer) => {
      const reviewBefore = await publicRegister.reviewRows()
      await publicRegister.changeOnReview(WITHHOLD_QUESTION)
      await chooseWithholding(publicRegister, reason)
      const reasonPage = await publicRegister.formState()
      await publicRegister.back()
      const backOnce = pathOf(this.page)
      await publicRegister.back()
      const backTwice = await reviewState(publicRegister)

      await publicRegister.changeOnReview(WITHHOLD_QUESTION)
      await chooseWithholding(publicRegister, reason)
      await answer()
      return {
        reviewBefore,
        reasonPage,
        backOnce,
        backTwice,
        answered: await reviewState(publicRegister)
      }
    }

    const nationalSecurity = await switchTo(NATIONAL_SECURITY, () =>
      publicRegister.answerNationalSecurity('Yes', NATIONAL_SECURITY_DETAILS)
    )
    const commercial = await switchTo(COMMERCIAL, () =>
      publicRegister.saveCommercialConfidentialityDetails(CHANGED_DETAILS)
    )

    await publicRegister.changeOnReview(WITHHOLD_QUESTION)
    await chooseWithholding(publicRegister, null)
    const afterNo = pathOf(this.page)
    const status = (
      await this.page
        .locator('li.govuk-task-list__item', { hasText: PUBLIC_REGISTER_TASK })
        .first()
        .locator('.govuk-task-list__status')
        .innerText()
    ).trim()
    await openPublicRegisterTask(this.page)
    const reopened = await publicRegister.formState()

    this.data.withholdingChanges = {
      original,
      questionOpened,
      kept,
      switches: { nationalSecurity, commercial },
      afterNo,
      status,
      reopened
    }
  }
)

Then(
  'the withholding question opened from the review page showed the saved answer with no Cancel link, and Continue with the same answer returned to the review page unchanged',
  function () {
    const { questionOpened, kept, original } = this.data.withholdingChanges
    expect(questionOpened).toEqual({
      path: QUESTION_PAGE_PATH,
      selected: [
        'withholdConsent=yes',
        'withholdReason=commercialConfidentiality'
      ],
      reason: null,
      cancelLinks: 0
    })
    expect(kept).toEqual({ path: CHECK_ANSWERS_PATH, rows: original })
  }
)

Then(
  "each new reason's page was blank with no Cancel link, and Back twice returned to the review page with nothing changed",
  function () {
    const { nationalSecurity, commercial } =
      this.data.withholdingChanges.switches
    for (const [path, change] of [
      [NATIONAL_SECURITY_PATH, nationalSecurity],
      [COMMERCIAL_CONFIDENTIALITY_PATH, commercial]
    ]) {
      expect(change.reasonPage).toEqual({
        path,
        selected: [],
        reason: '',
        cancelLinks: 0
      })
      expect(change.backOnce).toBe(QUESTION_PAGE_PATH)
      expect(change.backTwice).toEqual({
        path: CHECK_ANSWERS_PATH,
        rows: change.reviewBefore
      })
    }
  }
)

Then(
  "answering each new reason's page returned to the review page with that reason's answers",
  function () {
    const { nationalSecurity, commercial } =
      this.data.withholdingChanges.switches
    expect(nationalSecurity.answered).toEqual({
      path: CHECK_ANSWERS_PATH,
      rows: [
        row(WITHHOLD_QUESTION, `Yes – ${NATIONAL_SECURITY}`),
        row(APPROVAL_QUESTION, 'Yes'),
        row(NATIONAL_SECURITY_DETAILS_QUESTION, NATIONAL_SECURITY_DETAILS)
      ]
    })
    expect(commercial.answered).toEqual({
      path: CHECK_ANSWERS_PATH,
      rows: [
        row(WITHHOLD_QUESTION, `Yes – ${COMMERCIAL}`),
        row(DETAILS_QUESTION, CHANGED_DETAILS)
      ]
    })
  }
)

Then(
  'changing the answer to "No" returned to the task list with the task {string}, and the task then opens the withholding question with "No" selected',
  function (status) {
    const { afterNo, reopened } = this.data.withholdingChanges
    expect(afterNo).toBe(TASK_LIST_PATH)
    expect(this.data.withholdingChanges.status).toBe(status)
    expect(reopened.path).toBe(QUESTION_PAGE_PATH)
    expect(reopened.selected).toEqual(['withholdConsent=no'])
  }
)

// --- ML-1669: the public register card on Check your answers and View details ---

const cardRow = (question, answer, noBorder = false) => ({
  question,
  answer,
  noBorder
})

When(
  'the user opens check your answers, changes the public register answers from its card to commercial confidentiality, then national security without and then with approval, and submits the application',
  { timeout: 400_000 },
  async function () {
    const page = this.page
    const publicRegister = new LcmlPublicRegisterPage(page)
    await completeMarinePlanPolicies(page)
    await ensureReadyForReviewAndSend(page)
    await page.locator('#review-and-send').click()
    await page.waitForLoadState('load')

    const returnedToCheckYourAnswers = []
    const backToCheckYourAnswers = async () => {
      await publicRegister.confirmCheckAnswers()
      returnedToCheckYourAnswers.push(pathOf(page))
      return publicRegister.cardState()
    }
    const cardChangeOpened = []
    const openReviewFromCard = async () => {
      await publicRegister.openCardChange()
      cardChangeOpened.push(pathOf(page))
    }

    const asNo = await publicRegister.cardState()
    await publicRegister.openCardChange()
    const changeFromNo = pathOf(page)
    await chooseWithholding(publicRegister, COMMERCIAL)
    await publicRegister.saveCommercialConfidentialityDetails(WITHHELD_DETAILS)
    const commercial = await backToCheckYourAnswers()

    await openReviewFromCard()
    await publicRegister.changeOnReview(WITHHOLD_QUESTION)
    await chooseWithholding(publicRegister, NATIONAL_SECURITY)
    await publicRegister.answerNationalSecurity('No')
    const withoutApproval = await backToCheckYourAnswers()

    await openReviewFromCard()
    await publicRegister.changeOnReview(APPROVAL_QUESTION)
    await publicRegister.answerNationalSecurity(
      'Yes',
      NATIONAL_SECURITY_DETAILS
    )
    const withApproval = await backToCheckYourAnswers()

    await page.locator('main button:has-text("Continue")').click()
    await page.waitForLoadState('load')
    await page
      .locator('button:has-text("Confirm and send information")')
      .click()
    await page.waitForLoadState('load')
    await openViewDetailsFromDashboard(this)
    const viewDetails = await publicRegister.cardState()

    this.data.withholdingCard = {
      asNo,
      changeFromNo,
      commercial,
      withoutApproval,
      withApproval,
      cardChangeOpened,
      returnedToCheckYourAnswers,
      viewDetails
    }
  }
)

Then(
  'the public register card first showed only {string} as {string}, and its Change link opened the withholding question',
  function (question, answer) {
    const { asNo, changeFromNo } = this.data.withholdingCard
    expect(question).toBe(WITHHOLD_QUESTION)
    expect(asNo).toEqual({
      rows: [cardRow(question, answer)],
      changeLinks: 1
    })
    expect(changeFromNo).toBe(QUESTION_PAGE_PATH)
  }
)

Then(
  'after withholding for commercial confidentiality the card showed {string} and {string} with the details',
  function (answer, detailsQuestion) {
    expect(this.data.withholdingCard.commercial.rows).toEqual([
      cardRow(WITHHOLD_QUESTION, answer),
      cardRow(detailsQuestion, WITHHELD_DETAILS)
    ])
  }
)

Then(
  'after withholding for national security without approval the card showed {string} and the approval answer {string}',
  function (answer, approvalAnswer) {
    expect(this.data.withholdingCard.withoutApproval.rows).toEqual([
      cardRow(WITHHOLD_QUESTION, answer),
      cardRow(APPROVAL_QUESTION, approvalAnswer)
    ])
  }
)

Then(
  "after getting approval the card showed the approval {string} and {string} with no line between them, and each time the card's Change link opened the review page and Continue returned to check your answers",
  function (approvalAnswer, detailsQuestion) {
    const { withApproval, cardChangeOpened, returnedToCheckYourAnswers } =
      this.data.withholdingCard
    expect(withApproval).toEqual({
      rows: [
        cardRow(WITHHOLD_QUESTION, `Yes – ${NATIONAL_SECURITY}`),
        cardRow(APPROVAL_QUESTION, approvalAnswer, true),
        cardRow(detailsQuestion, NATIONAL_SECURITY_DETAILS)
      ],
      changeLinks: 1
    })
    expect(cardChangeOpened).toEqual([CHECK_ANSWERS_PATH, CHECK_ANSWERS_PATH])
    expect(returnedToCheckYourAnswers).toEqual([
      CHECK_YOUR_ANSWERS_PATH,
      CHECK_YOUR_ANSWERS_PATH,
      CHECK_YOUR_ANSWERS_PATH
    ])
  }
)

Then(
  'the View details page shows the national security answers on the public register card with no Change link',
  function () {
    const { viewDetails, withApproval } = this.data.withholdingCard
    expect(viewDetails).toEqual({ rows: withApproval.rows, changeLinks: 0 })
  }
)
