export default class ConsultationsPage {
  constructor(page) {
    this.page = page
  }

  static PATH = /\/consultations$/

  get heading() {
    return this.page.locator('main h1')
  }

  get table() {
    return this.page.locator('main table')
  }

  get columnHeaders() {
    return this.table.locator('thead th')
  }

  get rows() {
    return this.table.locator('tbody tr')
  }

  get headerLinks() {
    return this.page.locator('.govuk-service-navigation__item a')
  }

  get currentHeaderLink() {
    return this.page.locator(
      '.govuk-service-navigation__item--active a, .govuk-service-navigation__item a[aria-current="page"]'
    )
  }

  get phaseBanner() {
    return this.page.locator('.govuk-phase-banner')
  }

  // The "Open (X)" tab above the table.
  get openTab() {
    return this.page.locator('.moj-sub-navigation__link', { hasText: 'Open' })
  }

  organisationName(name) {
    return this.page.locator('.app-border-bottom span', { hasText: name })
  }

  // Each column heading, whether it can be sorted, and its current sort.
  headings() {
    return this.columnHeaders.evaluateAll((headers) =>
      headers.map((header) => ({
        text: header.innerText.trim(),
        sortable: Boolean(header.querySelector('a')),
        sort: header.getAttribute('aria-sort')
      }))
    )
  }

  // Every row as its cells, each with its lines of text and, for the closing
  // date, the countdown, its colour and whether the date is bold.
  rowDetails() {
    return this.rows.evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) => {
          const contextual = cell.querySelector('.app-contextual-date')
          return {
            lines: cell.innerText
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean),
            countdown:
              contextual
                ?.querySelector('.app-contextual-date__label')
                ?.innerText.trim() ?? null,
            colour:
              contextual?.className.match(/app-contextual-date--(\w+)/)?.[1] ??
              null,
            bold: Boolean(
              cell.querySelector('strong.app-contextual-date__date')
            )
          }
        })
      )
    )
  }

  async sortBy(column) {
    await this.columnHeaders
      .filter({ hasText: column })
      .getByRole('link')
      .click()
    await this.page.waitForLoadState('load')
  }
}
