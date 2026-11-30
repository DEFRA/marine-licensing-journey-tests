@lcml @issue=ML-1509 @issue=ML-1631
Feature: LCML: Information published on the public register task
  As an applicant
  I want to be clear about what I am consenting to, and the reasons why I can withhold consent
  So that my application can be handled appropriately

  Scenario: The page asks whether information should be withheld and hides the reasons until asked
    Given an organisation user has started a marine licence application
    When the user opens the Information published on the public register task
    Then the page asks "Do you want to ask us to withhold any information from the public register?"
    And the withholding reasons are hidden
    And selecting "Yes" reveals the withholding reasons "National security reasons" and "Commercial or industrial confidentiality reasons"
    And selecting "No" hides the withholding reasons

  @issue=ML-1667 @issue=ML-1668 @issue=ML-1673 @issue=ML-1675
  Scenario Outline: Withholding information for <reason> goes through its page and the review page, completes the task, and its answers can be changed from the review page
    Given an organisation user has started a marine licence application
    When the user asks to withhold information for "<reason>" with approval "<approval>", and continues from the review page
    Then the "<follow-up page>" page was shown after the withholding question
    And the review page showed "<withhold answer>", the approval "<approval answer>" and the details row "<details row>"
    And the "Information published on the public register" task status is "Completed"
    And selecting the task again shows the review page with the same answers
    And changing the <change> answer from the review page shows the saved answers with no Cancel link, Back returns to the review page unchanged, and Save and continue returns to it with the new answer

    Examples:
      | reason                                           | approval | follow-up page                                                               | withhold answer                                        | approval answer                                                                                         | details row                    | change           |
      | Commercial or industrial confidentiality reasons | n/a      | Withholding information for commercial or industrial confidentiality reasons | Yes – Commercial or industrial confidentiality reasons | not shown                                                                                               | What you want withheld and why | withheld details |
      | National security reasons                        | Yes      | Withholding information for national security reasons                        | Yes – National security reasons                        | Yes                                                                                                     | What you want withheld         | approval         |
      | National security reasons                        | No       | Withholding information for national security reasons                        | Yes – National security reasons                        | No – If you get approval later, you can come back and change your answer before you submit your application. | not shown                      | approval         |

  @issue=ML-1675
  Scenario: Changing the withholding question from the review page goes through the new reason's blank page, and changing it to "No" returns to the task list
    Given an organisation user has started a marine licence application
    When the user withholds information for commercial confidentiality, then changes the withholding question from the review page without changing it, to national security, back to commercial confidentiality and to "No", going back from each new reason's page once
    Then the withholding question opened from the review page showed the saved answer with no Cancel link, and Continue with the same answer returned to the review page unchanged
    And each new reason's page was blank with no Cancel link, and Back twice returned to the review page with nothing changed
    And answering each new reason's page returned to the review page with that reason's answers
    And changing the answer to "No" returned to the task list with the task "Completed", and the task then opens the withholding question with "No" selected

  @issue=ML-1669
  Scenario: Check your answers shows each withholding answer, its Change link updates them through the review page, and View details shows them without a Change link
    Given an organisation user has completed all tasks with special legal powers "No", other authorities "No" and sharing consent "Yes"
    When the user opens check your answers, changes the public register answers from its card to commercial confidentiality, then national security without and then with approval, and submits the application
    Then the public register card first showed only "Do you want to ask us to withhold any information from the public register?" as "No", and its Change link opened the withholding question
    And after withholding for commercial confidentiality the card showed "Yes – Commercial or industrial confidentiality reasons" and "What you want withheld and why" with the details
    And after withholding for national security without approval the card showed "Yes – National security reasons" and the approval answer "No – Without approval, we cannot withhold information for national security reasons. We will publish it with the rest of your application. If you get approval before you submit, you can come back and change your answer."
    And after getting approval the card showed the approval "Yes" and "What you want withheld" with no line between them, and each time the card's Change link opened the review page and Continue returned to check your answers
    And the View details page shows the national security answers on the public register card with no Change link
