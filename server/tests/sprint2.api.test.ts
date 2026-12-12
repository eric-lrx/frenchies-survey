import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/prisma.js";
import { resetDatabase, tableCounts } from "./helpers/db.js";
import { createUser, loginCookie } from "./helpers/users.js";
import { VALID_SURVEY_BODY, createResponse, createSurvey, validAnswers } from "./helpers/surveys.js";

// Sprint 2 characterization tests: F-09, F-10, F-11, F-14 were coded before these tests,
// so they pin the behaviour that is already there against the acceptance criteria of
// docs/sprints/sprint-2/F-09..F-14. They are not TDD tests (no RED step).
const app = createApp();
let ownerId: number;
let ownerCookie: string;

beforeEach(async () => {
  await resetDatabase();
  ownerId = (await createUser("SURVEY_OWNER", { email: "camille@test.local" })).id;
  ownerCookie = await loginCookie(app, "camille@test.local");
});

const EDITED_BODY = {
  title: "Summer menu feedback",
  description: "New description.",
  questions: [
    { text: "How was the iced coffee?", type: "RATING" },
    { text: "Anything else to tell us?", type: "TEXT" },
  ],
};

describe("F-09 manage drafts (PUT and DELETE /api/surveys/:id)", () => {
  it("TEST-F09-01 replaces the title, description and questions of the owner's DRAFT survey", async () => {
    const survey = await createSurvey(ownerId);

    const res = await request(app).put(`/api/surveys/${survey.id}`).set("Cookie", ownerCookie).send(EDITED_BODY);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: survey.id, title: "Summer menu feedback", status: "DRAFT" });
    const stored = await prisma.survey.findUniqueOrThrow({
      where: { id: survey.id },
      include: { questions: { orderBy: { position: "asc" } } },
    });
    expect(stored.title).toBe("Summer menu feedback");
    expect(stored.description).toBe("New description.");
    expect(stored.questions.map((q) => [q.position, q.text, q.type])).toEqual([
      [1, "How was the iced coffee?", "RATING"],
      [2, "Anything else to tell us?", "TEXT"],
    ]);
  });

  it("TEST-F09-01b rejects an invalid edit with 400 and leaves the draft unchanged", async () => {
    const survey = await createSurvey(ownerId);

    const res = await request(app).put(`/api/surveys/${survey.id}`).set("Cookie", ownerCookie).send({ ...EDITED_BODY, title: "" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect((await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } })).title).toBe("Spring menu feedback");
    expect(await prisma.question.count({ where: { surveyId: survey.id } })).toBe(2);
  });

  it("TEST-F09-02 deletes the owner's DRAFT survey with its questions", async () => {
    const survey = await createSurvey(ownerId);

    const res = await request(app).delete(`/api/surveys/${survey.id}`).set("Cookie", ownerCookie);

    expect(res.status).toBe(204);
    expect(await prisma.survey.findUnique({ where: { id: survey.id } })).toBeNull();
    expect(await prisma.question.count({ where: { surveyId: survey.id } })).toBe(0);
  });

  it("TEST-F09-03 refuses to edit or delete a PUBLISHED or CLOSED survey with 409 (BR-04), changing nothing", async () => {
    for (const status of ["PUBLISHED", "CLOSED"] as const) {
      const survey = await createSurvey(ownerId, { status, title: `Already ${status}` });
      const before = await tableCounts();

      const put = await request(app).put(`/api/surveys/${survey.id}`).set("Cookie", ownerCookie).send(EDITED_BODY);
      const del = await request(app).delete(`/api/surveys/${survey.id}`).set("Cookie", ownerCookie);

      for (const res of [put, del]) {
        expect(res.status, status).toBe(409);
        // Observed code: NOT_A_DRAFT (the F-09 contract table says INVALID_STATUS).
        expect(res.body.error.code).toBe("NOT_A_DRAFT");
      }
      expect(await tableCounts()).toEqual(before);
      expect((await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } })).title).toBe(`Already ${status}`);
    }
  });

  it("TEST-F09-04 answers PUT and DELETE on another owner's DRAFT with 404, changing nothing", async () => {
    const other = await createUser("SURVEY_OWNER", { email: "other@test.local" });
    const survey = await createSurvey(other.id, { title: "Other owner draft" });

    const put = await request(app).put(`/api/surveys/${survey.id}`).set("Cookie", ownerCookie).send(EDITED_BODY);
    const del = await request(app).delete(`/api/surveys/${survey.id}`).set("Cookie", ownerCookie);

    for (const res of [put, del]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Survey not found." } });
    }
    expect((await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } })).title).toBe("Other owner draft");
  });
});

describe("F-10 close survey (POST /api/surveys/:id/close)", () => {
  it("TEST-F10-01 closes the owner's PUBLISHED survey and sets closedAt", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED" });

    const res = await request(app).post(`/api/surveys/${survey.id}/close`).set("Cookie", ownerCookie);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: survey.id, status: "CLOSED" });
    const stored = await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } });
    expect(stored.status).toBe("CLOSED");
    expect(stored.closedAt).not.toBeNull();
  });

  it("TEST-F10-02 refuses DRAFT -> CLOSED and CLOSED -> CLOSED with 409 INVALID_TRANSITION (BR-02)", async () => {
    for (const status of ["DRAFT", "CLOSED"] as const) {
      const survey = await createSurvey(ownerId, { status, title: `Is ${status}` });
      const before = await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } });

      const res = await request(app).post(`/api/surveys/${survey.id}/close`).set("Cookie", ownerCookie);

      expect(res.status, status).toBe(409);
      expect(res.body.error.code).toBe("INVALID_TRANSITION");
      expect(res.body.error.currentStatus).toBe(status);
      expect(await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } })).toEqual(before);
    }
  });

  it("TEST-F10-03 rejects a response submitted after the survey is closed (BR-05), storing nothing", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED" });
    await createUser("RESPONDENT", { email: "alice@test.local" });
    const respondentCookie = await loginCookie(app, "alice@test.local");
    expect((await request(app).post(`/api/surveys/${survey.id}/close`).set("Cookie", ownerCookie)).status).toBe(200);

    const res = await request(app)
      .post(`/api/open-surveys/${survey.id}/responses`)
      .set("Cookie", respondentCookie)
      .send(validAnswers(survey));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SURVEY_NOT_OPEN");
    expect(await prisma.response.count({ where: { surveyId: survey.id } })).toBe(0);
  });

  it("TEST-F10-04 answers close on another owner's PUBLISHED survey with 404, leaving it open", async () => {
    const other = await createUser("SURVEY_OWNER", { email: "other@test.local" });
    const survey = await createSurvey(other.id, { status: "PUBLISHED" });

    const res = await request(app).post(`/api/surveys/${survey.id}/close`).set("Cookie", ownerCookie);

    expect(res.status).toBe(404);
    expect((await prisma.survey.findUniqueOrThrow({ where: { id: survey.id } })).status).toBe("PUBLISHED");
  });
});

describe("F-11 my responses (GET /api/responses)", () => {
  it("TEST-F11-01 lists only the surveys the signed-in respondent answered, newest first", async () => {
    const s1 = await createSurvey(ownerId, { status: "PUBLISHED", title: "First survey" });
    const s2 = await createSurvey(ownerId, { status: "CLOSED", title: "Second survey" });
    const s3 = await createSurvey(ownerId, { status: "PUBLISHED", title: "Bruno only" });
    const alice = await createUser("RESPONDENT", { email: "alice@test.local" });
    const bruno = await createUser("RESPONDENT", { email: "bruno@test.local" });
    const r1 = await createResponse(s1, alice.id);
    const r2 = await createResponse(s2, alice.id);
    await createResponse(s3, bruno.id);
    await prisma.response.update({ where: { id: r1.id }, data: { submittedAt: new Date("2026-12-01T10:00:00Z") } });
    await prisma.response.update({ where: { id: r2.id }, data: { submittedAt: new Date("2026-12-02T10:00:00Z") } });
    const cookie = await loginCookie(app, "alice@test.local");

    const res = await request(app).get("/api/responses").set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((r: { id: number; surveyTitle: string; surveyStatus: string }) => [r.id, r.surveyTitle, r.surveyStatus])).toEqual([
      [r2.id, "Second survey", "CLOSED"],
      [r1.id, "First survey", "PUBLISHED"],
    ]);
    expect(JSON.stringify(res.body)).not.toContain("Bruno only");
  });

  it("TEST-F11-02 returns an empty list to a respondent who answered nothing", async () => {
    await createUser("RESPONDENT", { email: "alice@test.local" });
    const cookie = await loginCookie(app, "alice@test.local");

    const res = await request(app).get("/api/responses").set("Cookie", cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: [] });
  });
});

describe("F-14 individual responses and CSV (GET /api/surveys/:id/responses)", () => {
  it("TEST-F14-01 gives the owner each response with respondent, date and every answer", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED" });
    const alice = await createUser("RESPONDENT", { name: "Alice Martin", email: "alice@test.local" });
    const response = await createResponse(survey, alice.id, 9, 1);
    const [ratingQ, choiceQ] = survey.questions;

    const res = await request(app).get(`/api/surveys/${survey.id}/responses`).set("Cookie", ownerCookie);

    expect(res.status).toBe(200);
    expect(res.body.data.surveyId).toBe(survey.id);
    expect(res.body.data.questions).toHaveLength(2);
    expect(res.body.data.responses).toHaveLength(1);
    const [row] = res.body.data.responses;
    expect(row).toMatchObject({ id: response.id, respondentName: "Alice Martin", respondentEmail: "alice@test.local" });
    expect(Number.isNaN(Date.parse(row.submittedAt))).toBe(false);
    expect(row.answers).toEqual([
      { questionId: ratingQ.id, ratingValue: 9 },
      { questionId: choiceQ.id, optionId: choiceQ.options[1].id, optionLabel: "Iced tea" },
    ]);
  });

  it("TEST-F14-02 exports the same data as CSV (observed route: ?format=csv)", async () => {
    const survey = await createSurvey(ownerId, { status: "CLOSED" });
    const alice = await createUser("RESPONDENT", { name: "Alice \"Ali\" Martin", email: "alice@test.local" });
    await createResponse(survey, alice.id, 7, 2);

    const res = await request(app).get(`/api/surveys/${survey.id}/responses?format=csv`).set("Cookie", ownerCookie);

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/csv/);
    expect(res.headers["content-disposition"]).toBe(`attachment; filename="survey-${survey.id}-responses.csv"`);
    const lines = res.text.trimEnd().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('"Respondent","Email","Submitted at","How would you rate the new pastries?","Which drink did you order?"');
    expect(lines[1]).toMatch(/^"Alice ""Ali"" Martin","alice@test\.local","\d{4}-\d{2}-\d{2}T[^"]+","7","Espresso"$/);
  });

  it("TEST-F14-03 answers another owner's survey responses (JSON and CSV) with 404 and no data", async () => {
    const other = await createUser("SURVEY_OWNER", { email: "other@test.local" });
    const survey = await createSurvey(other.id, { status: "PUBLISHED", title: "Other owner survey" });
    const alice = await createUser("RESPONDENT", { email: "alice@test.local" });
    await createResponse(survey, alice.id);

    for (const path of [`/api/surveys/${survey.id}/responses`, `/api/surveys/${survey.id}/responses?format=csv`]) {
      const res = await request(app).get(path).set("Cookie", ownerCookie);
      expect(res.status, path).toBe(404);
      expect(res.body).toEqual({ error: { code: "NOT_FOUND", message: "Survey not found." } });
      expect(res.text).not.toContain("alice@test.local");
    }
  });
});
