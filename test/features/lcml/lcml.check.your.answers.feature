@lcml
Feature: LCML: Check your answers marine plan policies
  As an applicant
  I want to review and change my marine plan policy considerations on the Check your answers page
  So that I can confirm my answers before sending my information

  @issue=ML-1377 @issue=ML-1457 @issue=ML-1491 @issue=ML-1370
  Scenario: Check your answers shows the marine plan policies, fee estimate and invoicing cards
    Given an organisation user has completed a marine licence ready to review
    When the user opens the check your answers page
    Then the marine plan policies are displayed in a card per category directly beneath the site and activity cards
    And each marine plan policy is listed by title and code, in code order, with a Change link
    And the fee estimate and invoicing details cards are displayed beneath the Other permissions card
    And the invoicing details card shows the invoicing details entered
    And the invoicing details card has a Change link to the check invoicing details page

  @issue=ML-1703
  Scenario: Check your answers and View details show the supporting documents against their policies and in a card per document
    Given an organisation user has completed the site details for a marine licence application
    When the user completes every policy consideration, links one document to the first two policies and another to the second only, checks the supporting documents on Check your answers and sends the application
    Then each marine plan policy on Check your answers lists the supporting documents linked to it and where the information is, and a policy with no documents lists none
    And Check your answers shows a "Supporting document -" card for each document after the marine plan policies cards, with its type and policies and one Change link
    And that Change link opens the "Supporting documents" page with both documents, and Continue returns to Check your answers
    And View details shows the same supporting documents on the policies and in the document cards, with no Change links
    And the public View details page shows no supporting documents

  @issue=ML-1377
  Scenario: Changing a marine plan policy from check your answers opens the pre-populated consideration page
    Given an organisation user is on the check your answers page with completed marine plan policies
    When the user selects Change for the first marine plan policy
    Then the policy consideration page is pre-populated with my response and has no Cancel option

  @issue=ML-1377
  Scenario: Saving a changed marine plan policy returns to check your answers
    Given an organisation user is on the check your answers page with completed marine plan policies
    When the user selects Change for the first marine plan policy
    And the user updates the consideration and selects Save and continue
    Then the user is returned to the check your answers page

  @issue=ML-1377
  Scenario: Selecting Back from a marine plan policy consideration returns to check your answers
    Given an organisation user is on the check your answers page with completed marine plan policies
    When the user selects Change for the first marine plan policy
    And the user selects Back on the policy consideration page
    Then the user is returned to the check your answers page

  @issue=ML-1457
  Scenario: The invoicing details Change link opens the check invoicing details page
    Given an organisation user is on the check your answers page with completed marine plan policies
    When the user selects Change on the invoicing details card
    Then the check invoicing details page is displayed

  @issue=ML-1457
  Scenario: Finishing on the check invoicing details page returns to check your answers
    Given an organisation user is on the check your answers page with completed marine plan policies
    When the user selects Change on the invoicing details card
    And the user selects Continue on the check invoicing details page
    Then the user is returned to the check your answers page

  @issue=ML-1491
  Scenario: The fee estimate and invoicing details cards link to their change pages
    Given an organisation user has completed a marine licence ready to review
    When the user opens the check your answers page
    Then the fee estimate card has a Change link to the fee estimate page
    And the invoicing details card lists the invoicing rows in the check invoicing details format

  @issue=ML-1491
  Scenario Outline: Answering the changed fee estimate routes the user by the answer given
    Given an organisation user is on the check your answers page with completed marine plan policies
    When the user selects Change on the fee estimate card
    And the user agrees to the terms and answers "<answer>" to the fee estimate
    Then the fee estimate change lands on the "<destination>" page
    And selecting Finish leads to the "<after finish>" page

    Examples:
      | answer | destination                    | after finish       |
      | Yes    | check your answers             |                    |
      | No     | confirm fee estimate rejection | projects dashboard |

  @issue=ML-1491
  Scenario: Editing an invoicing detail from check your answers updates the invoicing details card
    Given an organisation user is on the check your answers page with completed marine plan policies
    When the user selects Change on the invoicing details card
    And the user changes the invoice contact full name
    And the user selects Continue on the check invoicing details page
    Then the user is returned to the check your answers page
    And the invoicing details card shows the updated full name
