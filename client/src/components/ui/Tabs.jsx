// client/src/components/ui/Tabs.jsx
// Accessible tab list (WAI-ARIA tabs pattern): roving tabindex, arrow keys / Home / End,
// aria-selected + aria-controls. The consumer renders the panel:
//   <div role="tabpanel" id={tabPanelId(prefix, value)} aria-labelledby={tabId(prefix, value)} tabIndex={0}>…</div>

import React, { useRef } from 'react';
import { clsx } from 'clsx';

export const tabId = (prefix, id) => `${prefix}-tab-${id}`;
export const tabPanelId = (prefix, id) => `${prefix}-panel-${id}`;

export const Tabs = ({ tabs, value, onChange, idPrefix = 'tabs', label = 'Sections', className = '' }) => {
  const refs = useRef({});

  const focusTab = (index) => {
    const next = tabs[(index + tabs.length) % tabs.length];
    onChange(next.id);
    refs.current[next.id]?.focus();
  };

  const onKeyDown = (event, index) => {
    switch (event.key) {
      case 'ArrowRight': event.preventDefault(); focusTab(index + 1); break;
      case 'ArrowLeft':  event.preventDefault(); focusTab(index - 1); break;
      case 'Home':       event.preventDefault(); focusTab(0); break;
      case 'End':        event.preventDefault(); focusTab(tabs.length - 1); break;
      default:
    }
  };

  return (
    <div className={clsx('overflow-x-auto overflow-y-hidden border-b border-slate-200 custom-scrollbar', className)}>
      <div role="tablist" aria-label={label} className="flex min-w-max gap-1">
        {tabs.map((tab, index) => {
          const selected = tab.id === value;
          return (
            <button
              key={tab.id}
              ref={(el) => { refs.current[tab.id] = el; }}
              type="button"
              role="tab"
              id={tabId(idPrefix, tab.id)}
              aria-selected={selected}
              aria-controls={tabPanelId(idPrefix, tab.id)}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={clsx(
                'relative whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 rounded-t-lg',
                selected
                  ? 'border-primary-600 text-primary-700'
                  : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default Tabs;
