import { useState } from 'react';
import { BarChart3, Download, Printer, Loader2 } from 'lucide-react';
import {
  ACCIDENT_TYPES, ATTEMPT_STATUSES, INJURY_SEVERITIES, LOCATION_SOURCES, NOTIFICATION_CHANNELS, INCIDENT_STATUSES, labelFor,
} from '@shared/constants.js';
import { api, downloadFile, errorMessage } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { BarChartCard } from '../../components/charts.jsx';
import EvaluationMetrics from '../../components/EvaluationMetrics.jsx';
import { Alert, EmptyState, PageHeader, StatCard } from '../../components/ui.jsx';
import { formatDateTime, ugandaToday } from '../../utils/format.js';

const monthAgo = () => new Date(Date.now() + 3 * 3600e3 - 29 * 86400e3).toISOString().slice(0, 10);

export default function AdminReports() {
  const toast = useToast();
  const [f, setF] = useState({ from: monthAgo(), to: ugandaToday(), simulated: '' });
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const generate = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await api.get('/admin/reports', { params: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
      setReport(data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    try {
      await downloadFile('/admin/incidents/export.csv', { dateFrom: f.from, dateTo: f.to, simulated: f.simulated || undefined }, `raers-incidents-${f.from}-to-${f.to}.csv`);
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  const statusMap = Object.fromEntries((report?.byStatus || []).map((r) => [r.key, r.count]));
  return (
    <div className="space-y-6">
      <PageHeader title="Reports" subtitle="Aggregate statistics for a date range (submission date, Uganda time)." />
      <form onSubmit={generate} className="card flex flex-wrap items-end gap-3 p-4 print:hidden">
        <div><label className="label" htmlFor="r-from">From</label><input id="r-from" type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>
        <div><label className="label" htmlFor="r-to">To</label><input id="r-to" type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></div>
        <div>
          <label className="label" htmlFor="r-sim">Incidents</label>
          <select id="r-sim" className="input" value={f.simulated} onChange={(e) => setF({ ...f, simulated: e.target.value })}>
            <option value="">Simulated + real</option><option value="true">Simulated only</option><option value="false">Not simulated</option>
          </select>
        </div>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BarChart3 className="h-4 w-4" />} Generate report</button>
        {report && <button type="button" className="btn-secondary" onClick={exportCsv}><Download className="h-4 w-4" /> Export incidents CSV</button>}
        {report && <button type="button" className="btn-secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</button>}
      </form>
      {error && <Alert type="error">{error}</Alert>}
      {!report && !busy && <div className="card"><EmptyState icon={BarChart3} title="Choose a date range and generate a report" /></div>}

      {report && (
        <>
          <p className="text-xs text-slate-500">Generated {formatDateTime(report.generatedAt)} · {report.filters.from || 'start'} to {report.filters.to || 'today'}{report.filters.simulated === 'true' ? ' · simulated only' : report.filters.simulated === 'false' ? ' · not simulated' : ''}</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Incidents" value={report.total} />
            <StatCard label="Acknowledged or later" value={['acknowledged', 'assigned', 'in_progress', 'resolved'].reduce((s, k) => s + (statusMap[k] || 0), 0)} tone="green" />
            <StatCard label="Resolved" value={statusMap.resolved || 0} tone="green" />
            <StatCard label="Closed" value={statusMap.closed || 0} tone="slate" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <BarChartCard title="Incidents by day" data={report.byDay} xKey="key" formatX={(d) => String(d).slice(5)} />
            <BarChartCard title="Incidents by status" data={INCIDENT_STATUSES.map((s) => ({ key: s.label, count: statusMap[s.value] || 0 }))} xKey="key" horizontal />
            <BarChartCard title="Incidents by accident type" data={report.byType} xKey="key" formatX={(v) => labelFor(ACCIDENT_TYPES, v)} horizontal />
            <BarChartCard title="Incidents by reported severity" data={report.bySeverity} xKey="key" formatX={(v) => labelFor(INJURY_SEVERITIES, v)} horizontal />
            <BarChartCard title="Incidents by district (top 15)" data={report.byDistrict} xKey="key" horizontal />
            <BarChartCard title="Location source" data={report.byLocationSource} xKey="key" formatX={(v) => labelFor(LOCATION_SOURCES, v)} horizontal />
          </div>
          <section className="card p-4">
            <h2 className="mb-3 text-sm font-semibold text-navy-900">Notification attempts by channel and outcome</h2>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Channel</th>{ATTEMPT_STATUSES.map((s) => <th key={s.value} className="text-right">{s.label}</th>)}</tr></thead>
                <tbody>
                  {NOTIFICATION_CHANNELS.map((c) => (
                    <tr key={c.value}><td className="font-medium">{c.label}</td>
                      {ATTEMPT_STATUSES.map((s) => <td key={s.value} className="text-right tabular-nums">{report.channels.find((x) => x.channel === c.value && x.status === s.value)?.count || 0}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card p-4">
            <h2 className="mb-3 text-sm font-semibold text-navy-900">Evaluation metrics</h2>
            <EvaluationMetrics m={report.evaluation} />
          </section>
        </>
      )}
    </div>
  );
}
