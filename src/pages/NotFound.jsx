import { Link } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="container-page flex flex-col items-center py-20 text-center">
      <MapPinOff className="h-12 w-12 text-slate-400" aria-hidden />
      <h1 className="mt-4 text-2xl font-bold text-navy-900">Page not found</h1>
      <p className="mt-2 text-slate-600">The page you are looking for does not exist or has moved.</p>
      <div className="mt-6 flex gap-3">
        <Link to="/" className="btn-secondary">Go home</Link>
        <Link to="/report" className="btn-danger">Report an accident</Link>
      </div>
    </div>
  );
}
