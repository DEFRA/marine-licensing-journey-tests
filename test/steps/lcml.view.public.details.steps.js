import { Given, When, Then } from '@cucumber/cucumber'
import { expect } from '@playwright/test'
import {
  completeManualCircleApp,
  submitMarineLicence,
  openPublicViewDetailsAsExternalUser
} from '../support/lcml-helpers.js'

Given(
  'an organisation user has submitted a marine licence application with marine plan policies, withholding nothing from the public register',
  { timeout: 180_000 },
  async function () {
    await completeManualCircleApp(this, { consent: 'Yes' })
    await submitMarineLicence(this)
  }
)

When(
  'an external user opens the public View details page using the application reference',
  async function () {
    await openPublicViewDetailsAsExternalUser(this)
  }
)

Then(
  'the public View details page responds with status {int}',
  function (status) {
    const response = this.publicViewDetailsResponse
    expect(response, 'public View details navigation response').toBeTruthy()
    expect(response.status(), `GET ${response.url()}`).toBe(status)
  }
)
