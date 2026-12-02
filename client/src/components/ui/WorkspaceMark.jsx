import { useState } from 'react';

export function WorkspaceMark({ brand, className = '' }) {
  const [failed, setFailed] = useState('');
  const logo = brand?.logoUrl;
  return (
    <span
      aria-hidden="true"
      className={`workspace-mark grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-line font-semibold ${className}`}
      style={{ '--workspace-accent': brand?.accentColor }}
    >
      {logo && logo !== failed
        ? <img className="h-full w-full object-contain" src={logo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(logo)} />
        : (brand?.displayName || 'D').slice(0, 1).toLocaleUpperCase()}
    </span>
  );
}
