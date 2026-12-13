import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/prisma.js";
import { resetDatabase } from "./helpers/db.js";
import { createUser, loginCookie } from "./helpers/users.js";
import { VALID_SURVEY_BODY, createSurvey, validAnswers } from "./helpers/surveys.js";

const app = createApp();
let ownerId: number;
let ownerCookie: string;

beforeEach(async () => {
  await resetDatabase();
  ownerId = (await createUser("SURVEY_OWNER", { email: "camille@test.local" })).id;
  ownerCookie = await loginCookie(app, "camille@test.local");
});

describe("F-16 anonymous mode", () => {
  it("TEST-F16-01 creates a survey with anonymous = true", async () => {
    const res = await request(app)
      .post("/api/surveys")
      .set("Cookie", ownerCookie)
      .send({ ...VALID_SURVEY_BODY, anonymous: true });

    expect(res.status).toBe(201);
    expect(res.body.data.anonymous).toBe(true);
    const stored = await prisma.survey.findUniqueOrThrow({ where: { id: res.body.data.id } });
    expect(stored.anonymous).toBe(true);
  });

  it("TEST-F16-02 stores anonymous response (respondentId kept for uniqueness but hidden from owner)", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED", anonymous: true });
    await createUser("RESPONDENT", { email: "alice@test.local" });
    const respondentCookie = await loginCookie(app, "alice@test.local");

    const res = await request(app)
      .post(`/api/open-surveys/${survey.id}/responses`)
      .set("Cookie", respondentCookie)
      .send(validAnswers(survey));

    expect(res.status).toBe(201);
    const stored = await prisma.response.findFirst({ where: { surveyId: survey.id } });
    expect(stored).not.toBeNull();
  });

  it("TEST-F16-03 rejects duplicate anonymous response from same respondent", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED", anonymous: true });
    await createUser("RESPONDENT", { email: "alice@test.local" });
    const respondentCookie = await loginCookie(app, "alice@test.local");

    const first = await request(app)
      .post(`/api/open-surveys/${survey.id}/responses`)
      .set("Cookie", respondentCookie)
      .send(validAnswers(survey));
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/api/open-surveys/${survey.id}/responses`)
      .set("Cookie", respondentCookie)
      .send(validAnswers(survey));
    expect(second.status).toBe(409);
  });

  it("TEST-F16-04 blocks individual responses for anonymous survey", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED", anonymous: true });

    const res = await request(app)
      .get(`/api/surveys/${survey.id}/responses`)
      .set("Cookie", ownerCookie);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ANONYMOUS_SURVEY");
  });

  it("TEST-F16-05 rejects changing anonymous flag on a published survey via PUT", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED" });

    const res = await request(app)
      .put(`/api/surveys/${survey.id}`)
      .set("Cookie", ownerCookie)
      .send({ ...VALID_SURVEY_BODY, anonymous: true });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("NOT_A_DRAFT");
  });
});
