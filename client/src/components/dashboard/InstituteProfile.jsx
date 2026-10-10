// client/src/components/dashboard/InstituteProfile.jsx
// The institute's own identity (name, legal name, address handle, status, location) as a description list. A field that is empty is
// shown as "Not set" — never left blank and never filled with something made up.

import React from 'react';
import { StatusBadge } from '../data-display';
import { joinLocation, orNotSet } from '../../utils/dashboardPresentation';

const Row = ({ term, children }) => (
  <div className="min-w-0">
    <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">{term}</dt>
    <dd className="mt-0.5 break-words text-sm text-slate-900">{children}</dd>
  </div>
);

export const InstituteProfile = ({ institute }) => {
  if (!institute) return null;
  const location = institute.location ? joinLocation(institute.location.city, institute.location.state) : '';

  return (
    <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Row term="Name">{institute.name}</Row>
      <Row term="Legal name">{orNotSet(institute.legalName)}</Row>
      <Row term="Location">{orNotSet(location)}</Row>
      <Row term="Address handle">{orNotSet(institute.slug)}</Row>
      <Row term="Status">{typeof institute.status === 'string' ? <StatusBadge status={institute.status} /> : 'Not set'}</Row>
    </dl>
  );
};

export default InstituteProfile;
