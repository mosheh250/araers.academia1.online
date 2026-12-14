import { useState } from 'react';
import { Star, MessageSquare } from 'lucide-react';
import { api, errorMessage } from '../services/api.js';
import { Alert } from './ui.jsx';

function Rating({ value, onChange, label, name }) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="flex gap-1" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer" title={`${n} of 5`}>
            <input type="radio" name={name} className="sr-only" checked={value === n} onChange={() => onChange(n)} />
            <Star className={`h-8 w-8 ${n <= value ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}`} aria-hidden />
            <span className="sr-only">{n} of 5</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Voluntary usability feedback for the pilot evaluation (Objective 5). */
export default function FeedbackForm({ reference }) {
  const [ease, setEase] = useState(0);
  const [clarity, setClarity] = useState(0);
  const [comment, setComment] = useState('');
  const [state, setState] = useState({ busy: false, done: false, error: '' });

  if (state.done) return <Alert type="success">Thank you. Your feedback helps evaluate the RAERS prototype.</Alert>;

  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, done: false, error: '' });
    try {
      await api.post('/feedback', { reference, easeRating: ease, clarityRating: clarity || undefined, comment });
      setState({ busy: false, done: true, error: '' });
    } catch (err) {
      setState({ busy: false, done: false, error: errorMessage(err) });
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-center gap-2 text-navy-900"><MessageSquare className="h-5 w-5" aria-hidden /><h2 className="font-semibold">How was reporting? (optional)</h2></div>
      <Rating name="ease" label="How easy was it to submit the report?" value={ease} onChange={setEase} />
      <Rating name="clarity" label="How clear were the location steps?" value={clarity} onChange={setClarity} />
      <textarea className="input" rows={2} maxLength={1000} placeholder="Any comments? (do not include personal details)" value={comment} onChange={(e) => setComment(e.target.value)} />
      {state.error && <Alert type="error">{state.error}</Alert>}
      <button type="submit" className="btn-secondary" disabled={!ease || state.busy}>{state.busy ? 'Sending…' : 'Send feedback'}</button>
    </form>
  );
}
