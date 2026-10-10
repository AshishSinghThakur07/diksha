// client/src/components/dashboard/BranchConfiguration.jsx
// The branch's EFFECTIVE localization settings and where each one comes from (branch override → institute → platform default), as
// resolved by the server (Module 06). The source is a visible label, not only a colour.

import React from 'react';
import { Badge } from '../data-display';
import { SETTING_LABELS, formatSettingValue, settingSource } from '../../utils/dashboardPresentation';

export const BranchConfiguration = ({ configuration }) => {
  if (!configuration) return null;

  return (
    <dl className="divide-y divide-slate-100">
      {Object.keys(SETTING_LABELS).map((key) => {
        const line = configuration[key];
        const source = settingSource(line && line.source);
        return (
          <div key={key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
            <dt className="text-sm text-slate-600">{SETTING_LABELS[key]}</dt>
            <dd className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-900">
              <span>{formatSettingValue(key, line && line.value)}</span>
              <Badge variant={source.variant} size="sm">{source.label}</Badge>
            </dd>
          </div>
        );
      })}
    </dl>
  );
};

export default BranchConfiguration;
