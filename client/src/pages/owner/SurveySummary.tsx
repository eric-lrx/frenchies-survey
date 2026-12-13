import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError, type DailyCount, type QuestionSummary, type SurveySummary as Summary } from "../../api.js";
import StatusBadge from "../../components/StatusBadge.js";
import { Loading, LoadError } from "../../components/Feedback.js";

const RATING_VALUES = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"] as const;

const percent = (count: number, total: number) => (total === 0 ? 0 : Math.round((count / total) * 100));

export default function SurveySummary() {
  const { id } = useParams();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const load = useCallback(() => {
    setError("");
    setNotFound(false);
    setSummary(null);
    api
      .getSummary(Number(id), from || undefined, to || undefined)
      .then(setSummary)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
        else setError(err instanceof ApiError ? err.message : "The results could not be loaded.");
      });
  }, [id, from, to]);

  useEffect(load, [load]);

  if (notFound) {
    return (
      <div className="cf-panel">
        <p>This survey does not exist or is not yours.</p>
        <Link to="/owner/surveys">Back to my surveys</Link>
      </div>
    );
  }
  if (error) return <LoadError message={error} onRetry={load} />;
  if (!summary) return <Loading label="Loading the results…" />;

  const total = summary.responseCount;
  return (
    <section aria-labelledby="summary-title">
      <p className="mb-2">
        <Link to={`/owner/surveys/${summary.surveyId}`}>← Back to the survey</Link>
      </p>
      <div className="d-flex flex-wrap align-items-center gap-2 mb-2">
        <h1 id="summary-title" className="h4 mb-0">
          Results: {summary.title}
        </h1>
        <StatusBadge status={summary.status} />
      </div>

      <div className="cf-panel mb-3">
        <h2 className="h6">Date filter</h2>
        <div className="row g-2 align-items-end">
          <div className="col-auto">
            <label htmlFor="filter-from" className="form-label small">From</label>
            <input id="filter-from" type="date" className="form-control form-control-sm" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="col-auto">
            <label htmlFor="filter-to" className="form-label small">To</label>
            <input id="filter-to" type="date" className="form-control form-control-sm" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="col-auto">
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => { setFrom(""); setTo(""); }}>
              Clear
            </button>
          </div>
        </div>
      </div>

      <p className="summary-count">{total === 0 ? "No responses yet" : total === 1 ? "1 response" : `${total} responses`}</p>

      {summary.dailyCounts.length > 0 && <DailyChart counts={summary.dailyCounts} />}

      {summary.questions.map((q) => (
        <div key={q.questionId} className="cf-panel mb-3">
          {q.type === "RATING" ? <RatingResult q={q} /> : q.type === "CHOICE" ? <ChoiceResult q={q} total={total} /> : <TextResult q={q} />}
        </div>
      ))}
    </section>
  );
}

function DailyChart({ counts }: { counts: DailyCount[] }) {
  const max = Math.max(1, ...counts.map((c) => c.count));
  const barWidth = Math.max(20, Math.min(60, Math.floor(500 / counts.length)));
  const chartHeight = 120;
  return (
    <div className="cf-panel mb-3">
      <h2 className="h6">Daily responses</h2>
      <div style={{ overflowX: "auto" }}>
        <svg
          width={counts.length * (barWidth + 4) + 20}
          height={chartHeight + 40}
          role="img"
          aria-label="Daily response counts bar chart"
        >
          {counts.map((c, i) => {
            const barH = max > 0 ? (c.count / max) * chartHeight : 0;
            const x = 10 + i * (barWidth + 4);
            return (
              <g key={c.date}>
                <rect x={x} y={chartHeight - barH} width={barWidth} height={barH} fill="var(--bs-primary, #6d4c3d)" rx={2} />
                <text x={x + barWidth / 2} y={chartHeight - barH - 4} textAnchor="middle" fontSize={11}>{c.count}</text>
                <text x={x + barWidth / 2} y={chartHeight + 14} textAnchor="middle" fontSize={9} transform={`rotate(-45,${x + barWidth / 2},${chartHeight + 14})`}>
                  {c.date.slice(5)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function RatingResult({ q }: { q: Extract<QuestionSummary, { type: "RATING" }> }) {
  const max = Math.max(1, ...RATING_VALUES.map((v) => q.distribution[v]));
  return (
    <>
      <h2 id={`q${q.questionId}-title`} className="h6">
        {q.text}
      </h2>
      <p className="mb-2">
        Average: <strong>{q.average === null ? "—" : `${q.average.toFixed(1)} / 10`}</strong>
      </p>
      <table className="table table-sm summary-table mb-0" aria-labelledby={`q${q.questionId}-title`}>
        <thead>
          <tr>
            <th scope="col">Rating</th>
            <th scope="col">Responses</th>
          </tr>
        </thead>
        <tbody>
          {RATING_VALUES.map((v) => (
            <tr key={v}>
              <th scope="row">{v}</th>
              <td>
                <span className="summary-bar" aria-hidden="true" style={{ width: `${(q.distribution[v] / max) * 100}%` }} />
                <span>{q.distribution[v]}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function TextResult({ q }: { q: Extract<QuestionSummary, { type: "TEXT" }> }) {
  return (
    <>
      <h2 className="h6">{q.text}</h2>
      <p className="mb-0">{q.answerCount === 0 ? "No answers yet" : `${q.answerCount} text answer${q.answerCount !== 1 ? "s" : ""}`}</p>
    </>
  );
}

function ChoiceResult({ q, total }: { q: Extract<QuestionSummary, { type: "CHOICE" }>; total: number }) {
  return (
    <>
      <h2 id={`q${q.questionId}-title`} className="h6">
        {q.text}
      </h2>
      <table className="table table-sm summary-table mb-0" aria-labelledby={`q${q.questionId}-title`}>
      <thead>
        <tr>
          <th scope="col">Option</th>
          <th scope="col">Responses</th>
          <th scope="col">Share</th>
        </tr>
      </thead>
      <tbody>
        {q.options.map((o) => (
          <tr key={o.optionId}>
            <th scope="row">{o.label}</th>
            <td>
              <span className="summary-bar" aria-hidden="true" style={{ width: `${percent(o.count, total)}%` }} />
              <span>{o.count}</span>
            </td>
            <td>{percent(o.count, total)}%</td>
          </tr>
        ))}
      </tbody>
      </table>
    </>
  );
}
