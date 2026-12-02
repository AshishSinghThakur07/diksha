import { ChevronDown, Monitor, Moon, Sun } from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext';

const options = { light: { label: 'Light', Icon: Sun }, dark: { label: 'Dark', Icon: Moon }, system: { label: 'System', Icon: Monitor } };

export function AppearanceControl({ className = '' }) {
  const { mode, setAppearance } = useAppearance();
  const { Icon } = options[mode];

  return (
    <label className={`relative inline-flex shrink-0 items-center ${className}`}>
      <Icon aria-hidden="true" size={15} className="pointer-events-none absolute left-2.5 text-muted" />
      <select aria-label="Appearance" value={mode} onChange={(event) => setAppearance(event.target.value)}
        className="h-9 appearance-none rounded-[var(--ui-radius-control)] border border-line bg-surface pl-8 pr-7 text-sm font-medium text-ink hover:bg-canvas focus-ring">
        {Object.entries(options).map(([value, option]) => <option key={value} value={value}>{option.label}</option>)}
      </select>
      <ChevronDown aria-hidden="true" size={13} className="pointer-events-none absolute right-2.5 text-muted" />
    </label>
  );
}
