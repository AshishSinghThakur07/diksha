// client/src/components/dashboard/BranchProfile.jsx
// The branch's identity and contact details as a description list, exactly as stored. Anything empty reads "Not set" — never blank,
// never invented.

import React from 'react';
import { Badge } from '../data-display';
import { addressLines, branchStatusMeta, orNotSet } from '../../utils/dashboardPresentation';

const Row = ({ term, children, wide = false }) => (
  <div className={`min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">{term}</dt>
    <dd className="mt-0.5 break-words text-sm text-slate-900">{children}</dd>
  </div>
);

export const BranchProfile = ({ branch }) => {
  if (!branch) return null;
  const status = branchStatusMeta(branch.status);
  const lines = addressLines(branch.address);

  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Row term="Name">{branch.name}</Row>
      <Row term="Code">{orNotSet(branch.code)}</Row>
      <Row term="Type">{branch.isHeadOffice ? <Badge variant="primary" size="sm">Head office</Badge> : 'Branch'}</Row>
      <Row term="Status">
        <Badge variant={status.variant} size="sm" dot>{status.label}</Badge>
      </Row>
      <Row term="Phone">{orNotSet(branch.phone)}</Row>
      <Row term="Email">{orNotSet(branch.email)}</Row>
      <Row term="Address" wide>
        {lines.length > 0 ? lines.map((line) => <span key={line} className="block">{line}</span>) : 'Not set'}
      </Row>
      {branch.description && <Row term="About" wide>{branch.description}</Row>}
    </dl>
  );
};

export default BranchProfile;
