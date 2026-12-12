# Contract changes

Changes made to an engineering contract after the feature was implemented. Each line
says what the contract said before, what it says now, why, and the commit that changed it.

| Date | Contract | Before | After | Reason | Commit |
|---|---|---|---|---|---|
| 2026-12-11 | F-09 Manage drafts (`docs/sprints/sprint-2/F-09-manage-drafts.md`), PUT and DELETE `/api/surveys/:id` | 409 error code `INVALID_STATUS` when the survey is not DRAFT | 409 error code `NOT_A_DRAFT` | Contract/code difference found by the characterization test TEST-F09-03 during the Sprint 2 integration (#55). The contract is aligned on the code, which is unchanged. | `b7d1bc5` |
| 2026-12-11 | F-14 Individual responses (`docs/sprints/sprint-2/F-14-individual-responses.md`), CSV export | `GET /api/surveys/:id/responses/csv` | `GET /api/surveys/:id/responses?format=csv` (text/csv, attachment `survey-<id>-responses.csv`) | Contract/code difference found by the characterization test TEST-F14-02 during the Sprint 2 integration (#55). The client (`SurveyResponses.tsx`) already links to `?format=csv`. The contract is aligned on the code, which is unchanged. | `b7d1bc5` |

Both contracts carry the revision line « Révision du 11/12/2026 : écart contrat/code
constaté pendant l'intégration, contrat aligné sur le code. » under their title.

Checked at the same time: the F-18 contract says 409 `INVALID_STATUS` for duplicating a
survey that is not CLOSED, and the code and TEST-F18-02 agree, so it is not changed.
