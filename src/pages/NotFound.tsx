import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-bold text-slate-900">Page not found</h1>
      <Link to="/" className="text-brand-700 underline">Back to the start</Link>
    </section>
  );
}
