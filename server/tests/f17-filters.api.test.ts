import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma } from "../src/prisma.js";
import { resetDatabase } from "./helpers/db.js";
import { createUser, loginCookie } from "./helpers/users.js";
import { createSurvey, createResponse } from "./helpers/surveys.js";

const app = createApp();
let ownerId: number;
let ownerCookie: string;

beforeEach(async () => {
  await resetDatabase();
  ownerId = (await createUser("SURVEY_OWNER", { email: "camille@test.local" })).id;
  ownerCookie = await loginCookie(app, "camille@test.local");
});

describe("F-17 analysis filters", () => {
  async function setupSurveyWithDatedResponses() {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED" });
    const r1 = await createUser("RESPONDENT", { email: "alice@test.local" });
    const r2 = await createUser("RESPONDENT", { email: "bob@test.local" });
    const r3 = await createUser("RESPONDENT", { email: "charlie@test.local" });

    const resp1 = await createResponse(survey, r1.id, 8, 0);
    const resp2 = await createResponse(survey, r2.id, 3, 1);
    const resp3 = await createResponse(survey, r3.id, 6, 2);

    await prisma.response.update({ where: { id: resp1.id }, data: { submittedAt: new Date("2026-12-01T10:00:00Z") } });
    await prisma.response.update({ where: { id: resp2.id }, data: { submittedAt: new Date("2026-12-05T14:00:00Z") } });
    await prisma.response.update({ where: { id: resp3.id }, data: { submittedAt: new Date("2026-12-10T09:00:00Z") } });

    return survey;
  }

  it("TEST-F17-01 filters summary by from and to dates", async () => {
    const survey = await setupSurveyWithDatedResponses();

    const res = await request(app)
      .get(`/api/surveys/${survey.id}/summary?from=2026-12-04&to=2026-12-06`)
      .set("Cookie", ownerCookie);

    expect(res.status).toBe(200);
    expect(res.body.data.responseCount).toBe(1);
  });

  it("TEST-F17-02 filters with from only (all responses from that date onward)", async () => {
    const survey = await setupSurveyWithDatedResponses();

    const res = await request(app)
      .get(`/api/surveys/${survey.id}/summary?from=2026-12-05`)
      .set("Cookie", ownerCookie);

    expect(res.status).toBe(200);
    expect(res.body.data.responseCount).toBe(2);
  });

  it("TEST-F17-03 returns all responses when no date filters (backward compatible)", async () => {
    const survey = await setupSurveyWithDatedResponses();

    const res = await request(app)
      .get(`/api/surveys/${survey.id}/summary`)
      .set("Cookie", ownerCookie);

    expect(res.status).toBe(200);
    expect(res.body.data.responseCount).toBe(3);
    expect(res.body.data.dailyCounts).toBeDefined();
  });

  it("TEST-F17-04 returns 400 when from > to", async () => {
    const survey = await createSurvey(ownerId, { status: "PUBLISHED" });

    const res = await request(app)
      .get(`/api/surveys/${survey.id}/summary?from=2026-12-10&to=2026-12-01`)
      .set("Cookie", ownerCookie);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_DATE_RANGE");
  });

  it("TEST-F17-05 dailyCounts matches actual daily submissions", async () => {
    const survey = await setupSurveyWithDatedResponses();

    const res = await request(app)
      .get(`/api/surveys/${survey.id}/summary`)
      .set("Cookie", ownerCookie);

    expect(res.status).toBe(200);
    const dailyCounts = res.body.data.dailyCounts as { date: string; count: number }[];
    expect(dailyCounts).toHaveLength(3);
    expect(dailyCounts.find((d) => d.date === "2026-12-01")?.count).toBe(1);
    expect(dailyCounts.find((d) => d.date === "2026-12-05")?.count).toBe(1);
    expect(dailyCounts.find((d) => d.date === "2026-12-10")?.count).toBe(1);
  });
});
