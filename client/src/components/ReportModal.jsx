import { useState } from "react";
import api from "../api/axios.js";

const REASONS = ["Spam", "Harassment", "Inappropriate Content", "Other"];

export default function ReportModal({ targetType, targetId, onClose }) {
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await api.post("/reports", { targetType, targetId, reason, details });
      setSubmitted(true);
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Could not submit your report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-heading"
        className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-xl"
      >
        <h2 id="report-heading" className="text-lg font-bold text-ink">
          Report {targetType === "user" ? "account" : targetType === "comment" ? "reply" : "post"}
        </h2>
        {submitted ? (
          <>
            <p role="status" className="mt-3 text-sm text-subtext">
              Thank you. Your report has been submitted for review.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 min-h-10 rounded-full bg-brand px-5 text-sm font-semibold text-white"
            >
              Done
            </button>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4">
            <label htmlFor="report-reason" className="text-sm font-semibold text-ink">
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="mt-2 min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-ink"
            >
              {REASONS.map((option) => <option key={option}>{option}</option>)}
            </select>
            <label htmlFor="report-details" className="mt-4 block text-sm font-semibold text-ink">
              Additional details (optional)
            </label>
            <textarea
              id="report-details"
              value={details}
              onChange={(event) => setDetails(event.target.value.slice(0, 1000))}
              maxLength={1000}
              rows={4}
              className="mt-2 w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
            />
            {error && <p role="alert" className="mt-3 text-sm text-accent">{error}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="min-h-10 rounded-full px-4 text-sm font-semibold text-subtext"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-10 rounded-full bg-brand px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {submitting ? "Submitting..." : "Submit report"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
