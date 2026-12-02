import { Link } from 'react-router-dom';
import { AppearanceControl } from './AppearanceControl';
import { WorkspaceMark } from './WorkspaceMark';
import { usePublicBrand } from '../../services/platformOperationsService';

export function AuthBrand({ description }) {
  const { data: brand } = usePublicBrand();
  return (
    <div className="mb-7 text-center">
      <Link to="/" className="inline-flex items-center gap-2 rounded-md text-lg font-semibold tracking-tight text-ink focus-ring">
        <WorkspaceMark brand={brand} className="h-8 w-8 text-sm" />
        <h1 className="break-words">{brand?.displayName || 'DIKSHA'}</h1>
      </Link>
      <p className="mt-2 text-sm text-muted">{brand ? 'Institute workspace' : description}</p>
      <AppearanceControl className="mt-4" />
    </div>
  );
}
