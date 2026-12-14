import { useState } from 'react';
import { ClipboardCheck, Plus, Download, Trash2, Star } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { api, downloadFile, errorMessage, fieldErrors } from '../../services/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import EvaluationMetrics from '../../components/EvaluationMetrics.jsx';
import { Alert, Badge, EmptyState, Field, Modal, PageHeader, Spinner, Toggle } from '../../components/ui.jsx';
import { formatDateTime, fmtNum, fmtPct } from '../../utils/format.js';

const ROLE_LABEL = { reporter: 'Reporter', responder: 'Response contact', admin: 'Administrator' };
const blankResult = (task) => ({ taskId: task?.id || '', participantCode: '', participantRole: task?.target_role || 'reporter', completed: true, durationSeconds: '', errorCount: 0, assistanceNeeded: false, easeRating: '', notes: '', incidentReference: '' });

export default function AdminEvaluation() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi('/admin/evaluation');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);

  const openResult = (task) => { setForm(blankResult(task)); setErrs({}); setModal('result'); };
  const openTask = () => { setForm({ code: '', title: '', targetRole: 'reporter', objective: '', successCriteria: '', isActive: true }); setErrs({}); setModal('task'); };

  const submit = async (url, success) => {
    setBusy(true);
    try {
      await api.post(url, form);
      toast(success, 'success');
      setModal(null);
      reload({ silent: true });
    } catch (err) {
      setErrs({ ...fieldErrors(err), _: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const removeResult = async (id) => {
    if (!window.confirm('Delete this evaluation result?')) return;
    try {
      await api.delete(`/admin/evaluation/results/${id}`);
      reload({ silent: true });
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  if (loading && !data) return <Spinner />;
  if (error) return <Alert type="error">{error}</Alert>;
  const taskStats = Object.fromEntries(data.metrics.taskCompletion.tasks.map((t) => [t.id, t]));

  return (
    <div className="space-y-6">
      <PageHeader title="Evaluation (Objective 5)" subtitle="Record and review controlled-prototype test sessions. Nothing here is pre-filled; results come only from what evaluators record."
        actions={<>
          <button type="button" className="btn-secondary" onClick={() => downloadFile('/admin/evaluation/export.csv', {}, 'raers-evaluation-results.csv').catch((e) => toast(errorMessage(e), 'error'))}><Download className="h-4 w-4" /> Export results CSV</button>
          <button type="button" className="btn-primary" onClick={() => openResult(data.tasks[0])}><Plus className="h-4 w-4" /> Record result</button>
        </>} />

      <Alert type="info">
        Use simulated scenarios only. Give each participant an anonymous code (e.g. P01) and do not record names. Measure task time with a stopwatch from the moment the task is read out to the participant.
      </Alert>

      <section className="card p-4">
        <h2 className="mb-3 font-semibold text-navy-900">System-measured metrics (all incidents)</h2>
        <EvaluationMetrics m={data.metrics} />
      </section>

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="font-semibold text-navy-900">Evaluation tasks</h2>
          <button type="button" className="btn-secondary btn-sm" onClick={openTask}><Plus className="h-4 w-4" /> Add task</button>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Code</th><th>Task</th><th>Role</th><th>Obj.</th><th className="text-right">Attempts</th><th className="text-right">Completion</th><th className="text-right">Avg time</th><th className="text-right">Avg errors</th><th className="text-right">Avg ease</th><th /></tr></thead>
            <tbody>
              {data.tasks.map((t) => {
                const s = taskStats[t.id];
                return (
                  <tr key={t.id}>
                    <td className="font-mono font-semibold">{t.code}</td>
                    <td><p>{t.title}</p>{t.success_criteria && <p className="text-xs text-slate-500">Success: {t.success_criteria}</p>}{!t.is_active && <Badge>inactive</Badge>}</td>
                    <td className="whitespace-nowrap">{ROLE_LABEL[t.target_role]}</td>
                    <td>{t.objective || '—'}</td>
                    <td className="text-right tabular-nums">{s?.attempts ?? 0}</td>
                    <td className="text-right tabular-nums">{fmtPct(s?.completionRatePct)}</td>
                    <td className="text-right tabular-nums">{s?.avgDurationSeconds != null ? `${s.avgDurationSeconds} s` : 'No data'}</td>
                    <td className="text-right tabular-nums">{fmtNum(s?.avgErrors)}</td>
                    <td className="text-right tabular-nums">{fmtNum(s?.avgEase)}</td>
                    <td><button type="button" className="btn-ghost btn-sm" onClick={() => openResult(t)}>Record</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-navy-900">Recorded results ({data.results.length})</h2>
        {!data.results.length ? <EmptyState icon={ClipboardCheck} title="No results recorded yet">Record results as participants complete each task during the pilot evaluation.</EmptyState> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Recorded</th><th>Task</th><th>Participant</th><th>Completed</th><th className="text-right">Time</th><th className="text-right">Errors</th><th>Assisted</th><th>Ease</th><th>Notes</th><th /></tr></thead>
              <tbody>
                {data.results.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs">{formatDateTime(r.recorded_at)}<p className="text-slate-500">{r.recorded_by_name}</p></td>
                    <td className="font-mono">{r.task_code}</td>
                    <td>{r.participant_code}<p className="text-xs text-slate-500">{ROLE_LABEL[r.participant_role]}</p></td>
                    <td>{r.completed ? <Badge tone="green">Yes</Badge> : <Badge tone="red">No</Badge>}</td>
                    <td className="text-right tabular-nums">{r.duration_seconds != null ? `${r.duration_seconds} s` : '—'}</td>
                    <td className="text-right tabular-nums">{r.error_count}</td>
                    <td>{r.assistance_needed ? 'Yes' : 'No'}</td>
                    <td>{r.ease_rating ?? '—'}</td>
                    <td className="max-w-xs text-xs">{r.notes}{r.incident_reference && <p className="font-mono text-slate-500">{r.incident_reference}</p>}</td>
                    <td><button type="button" className="btn-ghost btn-sm text-alert-700" onClick={() => removeResult(r.id)} aria-label="Delete result"><Trash2 className="h-4 w-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card overflow-hidden">
        <h2 className="border-b border-slate-100 px-4 py-3 font-semibold text-navy-900">User feedback ({data.feedback.length})</h2>
        {!data.feedback.length ? <EmptyState icon={Star} title="No feedback yet">Reporters can leave optional feedback after submitting a report.</EmptyState> : (
          <ul className="divide-y divide-slate-100">
            {data.feedback.map((fb) => (
              <li key={fb.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{ROLE_LABEL[fb.source]}</Badge>
                  <span>Ease <strong>{fb.ease_rating}/5</strong></span>
                  {fb.clarity_rating && <span>· Location clarity <strong>{fb.clarity_rating}/5</strong></span>}
                  {fb.reference && <span className="font-mono text-xs text-slate-500">{fb.reference}</span>}
                  <span className="text-xs text-slate-500">{formatDateTime(fb.created_at)}</span>
                </div>
                {fb.comment && <p className="mt-1 text-slate-700">{fb.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={modal === 'result'} onClose={() => setModal(null)} title="Record evaluation result"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={() => submit('/admin/evaluation/results', 'Result recorded.')}>Save result</button></>}>
        <div className="space-y-4">
          {errs._ && <Alert type="error">{errs._}</Alert>}
          <Field label="Task" htmlFor="e-task" required>
            <select id="e-task" className="input" value={form.taskId} onChange={(e) => { const t = data.tasks.find((x) => x.id === Number(e.target.value)); setForm({ ...form, taskId: Number(e.target.value), participantRole: t?.target_role || form.participantRole }); }}>
              {data.tasks.filter((t) => t.is_active).map((t) => <option key={t.id} value={t.id}>{t.code}: {t.title}</option>)}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Participant code" htmlFor="e-code" required error={errs.participantCode} hint="Anonymous, e.g. P01"><input id="e-code" className="input" value={form.participantCode} onChange={(e) => setForm({ ...form, participantCode: e.target.value })} /></Field>
            <Field label="Participant role" htmlFor="e-role" required>
              <select id="e-role" className="input" value={form.participantRole} onChange={(e) => setForm({ ...form, participantRole: e.target.value })}>
                {Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Duration (seconds)" htmlFor="e-dur" error={errs.durationSeconds}><input id="e-dur" type="number" min="0" className="input" value={form.durationSeconds} onChange={(e) => setForm({ ...form, durationSeconds: e.target.value })} /></Field>
            <Field label="Errors / wrong steps" htmlFor="e-err" error={errs.errorCount}><input id="e-err" type="number" min="0" className="input" value={form.errorCount} onChange={(e) => setForm({ ...form, errorCount: e.target.value })} /></Field>
            <Field label="Ease rating (1-5)" htmlFor="e-ease" error={errs.easeRating}>
              <select id="e-ease" className="input" value={form.easeRating} onChange={(e) => setForm({ ...form, easeRating: e.target.value })}>
                <option value="">Not asked</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Field>
            <Field label="Incident reference used" htmlFor="e-ref" error={errs.incidentReference}><input id="e-ref" className="input font-mono uppercase" placeholder="RAERS-2026-000001" value={form.incidentReference} onChange={(e) => setForm({ ...form, incidentReference: e.target.value })} /></Field>
          </div>
          <Toggle id="e-done" checked={form.completed} onChange={(v) => setForm({ ...form, completed: v })} label="Task completed successfully" />
          <Toggle id="e-help" checked={form.assistanceNeeded} onChange={(v) => setForm({ ...form, assistanceNeeded: v })} label="Participant needed assistance" />
          <Field label="Observations" htmlFor="e-notes"><textarea id="e-notes" className="input" rows={3} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
      </Modal>

      <Modal open={modal === 'task'} onClose={() => setModal(null)} title="Add evaluation task"
        footer={<><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="button" className="btn-primary" disabled={busy} onClick={() => submit('/admin/evaluation/tasks', 'Task added.')}>Add task</button></>}>
        <div className="space-y-4">
          {errs._ && <Alert type="error">{errs._}</Alert>}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Code" htmlFor="t-code" required error={errs.code}><input id="t-code" className="input uppercase" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="R4" /></Field>
            <Field label="Role" htmlFor="t-role" required>
              <select id="t-role" className="input" value={form.targetRole} onChange={(e) => setForm({ ...form, targetRole: e.target.value })}>
                {Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Objective (1-5)" htmlFor="t-obj"><input id="t-obj" type="number" min="1" max="5" className="input" value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} /></Field>
          </div>
          <Field label="Task description" htmlFor="t-title" required error={errs.title}><input id="t-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Success criteria" htmlFor="t-crit"><input id="t-crit" className="input" value={form.successCriteria} onChange={(e) => setForm({ ...form, successCriteria: e.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}
