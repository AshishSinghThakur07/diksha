import { Link } from 'react-router-dom';
import { AppearanceControl } from './AppearanceControl';

export function AuthBrand({ description }) {
  return (
    <div className="mb-7 text-center">
      <Link to="/" className="inline-flex items-center gap-2 rounded-md text-lg font-semibold tracking-tight text-ink focus-ring">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-sm text-inverse" aria-hidden="true">D</span>
        <h1>DIKSHA</h1>
      </Link>
      <p className="mt-2 text-sm text-muted">{description}</p>
      <AppearanceControl className="mt-4" />
    </div>
  );
}
