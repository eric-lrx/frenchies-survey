import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import SurveyDetail from "../src/pages/owner/SurveyDetail.js";
import EditSurvey from "../src/pages/owner/EditSurvey.js";

// Lab 7 (#49) moved the rating scale from 1-5 to 1-10 (FR-05, BR-08). Every label that
// shows the scale to a Survey Owner must say 1 to 10.
function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

const DRAFT = {
  id: 7,
  title: "Spring menu feedback",
  description: null,
  status: "DRAFT",
  ownerId: 1,
  createdAt: "2026-12-01T10:00:00.000Z",
  publishedAt: null,
  questions: [{ id: 21, position: 1, text: "How would you rate the new pastries?", type: "RATING", options: [] }],
};

function renderAt(path: string, pattern: string, element: JSX.Element) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={pattern} element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Rating scale labels (1 to 10)", () => {
  it("UI-LAB7-01 the survey detail page describes a rating question as 1 (very poor) to 10 (excellent)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ data: DRAFT }));
    renderAt("/owner/surveys/7", "/owner/surveys/:id", <SurveyDetail />);

    expect(await screen.findByText("Rating from 1 (very poor) to 10 (excellent)")).toBeInTheDocument();
    expect(screen.queryByText(/to 5 \(excellent\)/)).not.toBeInTheDocument();
  });

  it("UI-LAB7-02 the edit draft form offers the rating type as Rating (1 to 10)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ data: DRAFT }));
    renderAt("/owner/surveys/7/edit", "/owner/surveys/:id/edit", <EditSurvey />);

    expect(await screen.findByRole("option", { name: "Rating (1 to 10)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Rating (1 to 5)" })).not.toBeInTheDocument();
  });
});
