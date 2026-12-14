import { useState } from 'react';
import { Navigate, useLocation, useNavigate, Link } from 'react-router-dom';
import { LogIn, Lock, Eye, EyeOff } from 'lucide-react';
import { useAuth, homeForRole } from '../context/AuthContext.jsx';
import { errorMessage } from '../services/api.js';
import { Alert, Field } from '../components/ui.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeForRole(user.role)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const u = await login(email, password);
      const from = location.state?.from;
      const allowed = from && from.startsWith(homeForRole(u.role));
      navigate(allowed ? from : homeForRole(u.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container-page flex justify-center py-12 sm:py-20">
      <div className="w-full max-w-md">
        <div className="card card-pad">
          <div className="mb-6 flex items-center gap-3">
            <div className="rounded-lg bg-navy-900 p-2.5 text-white"><Lock className="h-5 w-5" aria-hidden /></div>
            <div>
              <h1 className="text-xl font-bold text-navy-900">Staff sign in</h1>
              <p className="text-sm text-slate-600">For authorised response contacts and administrators.</p>
            </div>
          </div>
          {error && <Alert type="error" className="mb-4">{error}</Alert>}
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Email" htmlFor="email" required>
              <input id="email" type="email" autoComplete="username" className="input" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Field label="Password" htmlFor="password" required>
              <div className="relative">
                <input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="input pr-10" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" className="absolute inset-y-0 right-0 px-3 text-slate-500" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
            <button type="submit" className="btn-primary w-full" disabled={busy || !email || !password}>
              <LogIn className="h-4 w-4" aria-hidden /> {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <p className="mt-6 text-xs text-slate-500">
            Accounts are created by the RAERS administrator. There is no public registration. Reporting an accident does not need an account:{' '}
            <Link to="/report" className="font-semibold text-alert-700 underline">report here</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
