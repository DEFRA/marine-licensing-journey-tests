import { expect } from '@playwright/test'

export const PUBLIC_REGISTER_TASK =
  'Information published on the public register'

export const NATIONAL_SECURITY_PATH =
  '/marine-licence/withholding-information-national-security'

export const COMMERCIAL_CONFIDENTIALITY_PATH =
  '/marine-licence/withholding-information-commercial-confidentiality'

export const CHECK_ANSWERS_PATH =
  '/marine-licence/sharing-your-project-information-publicly-check-answers'

export const WITHHOLD_REASONS = {
  'National security reasons': 'nationalSecurity',
  'Commercial or industrial confidentiality reasons':
    'commercialConfidentiality'
}

export default class LcmlPublicRegisterPage {
  constructor(page) {
    this.page = page
    this.withholdYes = page.locator(
      'input[name="withholdConsent"][value="yes"]'
    )
    this.withholdNo = page.locator('input[name="withholdConsent"][value="no"]')
    this.withholdReasonRadios = page.locator('input[name="withholdReason"]')
    this.saveAndContinue = page.locator(
      'button[type="submit"]:not([name="analytics"])'
    )
    this.withholdError = page.locator('#withholdConsent-error')
    this.withholdReasonError = page.locator('#withholdReason-error')
    this.projectNameCaption = page.locator('span.govuk-caption-l')
  }

  nationalSecurityApproval(answer) {
    return this.page.locator(
      `input[name="nationalSecurityApproval"][value="${answer.toLowerCase()}"]`
    )
  }

  isOnNationalSecurityPage() {
    return new URL(this.page.url()).pathname === NATIONAL_SECURITY_PATH
  }

  isOnCommercialConfidentialityPage() {
    return new URL(this.page.url()).pathname === COMMERCIAL_CONFIDENTIALITY_PATH
  }

  async saveCommercialConfidentialityDetails(details) {
    await this.page.locator('#reason').fill(details)
    await this.saveAndContinue.click()
    await this.page.waitForLoadState('load')
  }

  async answerNationalSecurity(answer, details) {
    await this.nationalSecurityApproval(answer).check()
    if (answer === 'Yes') {
      await this.page.locator('#reason').fill(details)
    }
    await this.saveAndContinue.click()
    await this.page.waitForLoadState('load')
  }

  heading() {
    return this.page.locator('main h1').first().innerText()
  }

  reviewRows() {
    return this.page
      .locator('main .govuk-summary-list__row')
      .evaluateAll((rows) =>
        rows.map((row) => ({
          question: row.querySelector('dt').innerText.trim(),
          answer: row
            .querySelector('.govuk-summary-list__value')
            .innerText.trim()
        }))
      )
  }

  async changeOnReview(question) {
    await this.page
      .locator('main .govuk-summary-list__row', {
        has: this.page.locator('dt', { hasText: question })
      })
      .getByRole('link', { name: /Change/ })
      .click()
    await this.page.waitForLoadState('load')
  }

  async back() {
    await this.page.locator('.govuk-back-link').click()
    await this.page.waitForLoadState('load')
  }

  // What a withholding page shows: its path, the selected radios and the
  // reason text, and whether it offers a Cancel link.
  formState() {
    return this.page.evaluate(() => ({
      path: document.location.pathname,
      selected: [...document.querySelectorAll('main input:checked')].map(
        (input) => `${input.name}=${input.value}`
      ),
      reason: document.querySelector('#reason')?.value ?? null,
      cancelLinks: [...document.querySelectorAll('main a')].filter(
        (link) => link.innerText.trim() === 'Cancel'
      ).length
    }))
  }

  // The public register card on Check your answers and View details.
  cardState() {
    return this.page.locator('#public-register-card').evaluate((card) => ({
      rows: [...card.querySelectorAll('.govuk-summary-list__row')].map(
        (row) => ({
          question: row.querySelector('dt').innerText.trim(),
          answer: row
            .querySelector('.govuk-summary-list__value')
            .innerText.trim(),
          noBorder: row.classList.contains('govuk-summary-list__row--no-border')
        })
      ),
      changeLinks: [...card.querySelectorAll('a')].filter((link) =>
        /Change/.test(link.innerText)
      ).length
    }))
  }

  async openCardChange() {
    await this.page
      .locator('#public-register-card')
      .getByRole('link', { name: /Change/ })
      .click()
    await this.page.waitForLoadState('load')
  }

  isOnCheckAnswersPage() {
    return new URL(this.page.url()).pathname === CHECK_ANSWERS_PATH
  }

  async confirmCheckAnswers() {
    await this.saveAndContinue.click()
    await this.page.waitForLoadState('load')
  }

  withholdReason(label) {
    return this.page.locator(
      `input[name="withholdReason"][value="${WITHHOLD_REASONS[label]}"]`
    )
  }

  async selectWithhold(withhold) {
    if (withhold) {
      await this.withholdYes.click()
    } else {
      await this.withholdNo.click()
    }
  }

  async completeAndSave(withhold, reason) {
    await this.selectWithhold(withhold)
    if (withhold && reason) {
      await this.withholdReason(reason).check()
    }
    await this.saveAndContinue.click()
  }

  async expectWithholdSelected(withhold) {
    const radio = withhold ? this.withholdYes : this.withholdNo
    await expect(radio).toBeChecked({ timeout: 30_000 })
  }

  async expectReasonsNotVisible() {
    await expect(this.withholdReasonRadios.first()).not.toBeVisible({
      timeout: 30_000
    })
  }
}
