import { fmtNum, fmtPct, formatDuration } from '../utils/format.js';

function Metric({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-0.5 text-xl font-bold tabular-nums text-navy-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

/** Objective 5 metrics computed from recorded data. Missing data shows "No data", never zero. */
export default function EvaluationMetrics({ m }) {
  if (!m) return null;
  return (
    <div className="space-y-5">
      <p className="text-xs text-slate-500">Based on {m.sampleSize} incident report(s) in the selected range. Values marked "No data" have nothing recorded yet.</p>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Reporting & location (Objectives 1-2)</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Metric label="Report completeness (avg)" value={fmtPct(m.reportCompleteness.averagePct)} sub={`Share of ${m.reportCompleteness.fieldsMeasured} key fields provided`} />
          <Metric label="Clear location" value={fmtPct(m.locationClarity.clearPct)} sub="Coordinates, or district + road/landmark" />
          <Metric label="With coordinates" value={fmtPct(m.locationClarity.withCoordinatesPct)} />
          <Metric label="GPS-sourced" value={fmtPct(m.locationClarity.gpsSourcePct)} />
          <Metric label="Location confirmed by reporter" value={fmtPct(m.locationClarity.confirmedByReporterPct)} />
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Notification (Objective 3)</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Metric label="Notifications created" value={fmtNum(m.notifications.created)} />
          <Metric label="Accepted by a channel" value={fmtPct(m.notifications.acceptanceRatePct)} sub={`${m.notifications.acceptedByChannel} notification(s)`} />
          <Metric label="Confirmed delivery rate" value={fmtPct(m.notifications.deliveryRatePct)} sub={`${m.notifications.confirmedDelivered} confirmed`} />
          <Metric label="Acknowledgement rate" value={fmtPct(m.notifications.acknowledgementRatePct)} sub={`${m.notifications.acknowledged} acknowledged`} />
          <Metric label="Time to first acknowledgement" value={formatDuration(m.timeToFirstAck.medianMinutes)} sub={m.timeToFirstAck.incidentsAcknowledged ? `median · avg ${formatDuration(m.timeToFirstAck.averageMinutes)} · n=${m.timeToFirstAck.incidentsAcknowledged}` : 'No acknowledgements yet'} />
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-navy-900">Status visibility & usability (Objectives 4-5)</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <Metric label="Tracking lookups" value={fmtNum(m.statusVisibility.trackingLookups)} sub="Successful public status checks" />
          <Metric label="Incidents tracked by reporter" value={fmtPct(m.statusVisibility.incidentsTrackedPct)} />
          <Metric label="Task completion rate" value={fmtPct(m.taskCompletion.completionRatePct)} sub={`${m.taskCompletion.attempts} recorded task attempt(s)`} />
          <Metric label="Feedback: ease (1-5)" value={fmtNum(m.feedback.averageEase)} sub={`${m.feedback.responses} response(s)`} />
          <Metric label="Feedback: location clarity (1-5)" value={fmtNum(m.feedback.averageClarity)} />
        </div>
      </div>
    </div>
  );
}
