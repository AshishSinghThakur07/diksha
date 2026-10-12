// client/src/components/students/StudentProfile.jsx
// The read-only profile of one student: what the institute holds about them, in groups.
//
// Only what the server sent is shown. The personal details (date of birth, gender, contact, address) are present only for a caller who may see them;
// when the keys are absent the profile says so, instead of showing "Not provided" — a hidden field must never be mistaken for an empty one.

import React from 'react';
import { Card } from '../ui';
import { Alert } from '../feedback';
import { formatDay } from '../../utils/studentPresentation';

const Field = ({ label, children, mono = false }) => (
  <div className="min-w-0">
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-600">{label}</dt>
    <dd className={`mt-0.5 break-words text-sm text-slate-900 ${mono ? 'font-mono' : ''}`}>{children || <span className="text-slate-600">Not provided</span>}</dd>
  </div>
);

const GENDER_LABEL = Object.freeze({ male: 'Male', female: 'Female', other: 'Other' });

const addressLines = (address) => {
  if (!address) return '';
  return [address.line1, address.line2, [address.city, address.pincode].filter(Boolean).join(' '), address.state, address.country].filter(Boolean).join(', ');
};

const enrollmentText = (student) => {
  if (student.enrollment && student.enrollment.open) return `Enrolled since ${formatDay(student.enrollment.since)}`;
  return `Enrollment ended (${student.status})`;
};

/** @param {{ student: object }} props  the API DTO */
export const StudentProfile = ({ student }) => {
  const personalVisible = Object.hasOwn(student, 'phone');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <Card.Header><h2 className="text-sm font-semibold text-slate-900">Admission</h2></Card.Header>
          <Card.Body>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Admission number" mono>{student.admissionNumber}</Field>
              <Field label="Branch">{student.branch ? student.branch.name : ''}</Field>
              <Field label="Admitted on">{formatDay(student.admissionDate)}</Field>
              <Field label="Enrollment">{enrollmentText(student)}</Field>
              <Field label="Grade / class">{student.grade}</Field>
              <Field label="School or college">{student.schoolName}</Field>
            </dl>
          </Card.Body>
        </Card>

        {personalVisible ? (
          <Card>
            <Card.Header><h2 className="text-sm font-semibold text-slate-900">Personal details</h2></Card.Header>
            <Card.Body>
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label="Date of birth">{formatDay(student.dateOfBirth)}</Field>
                <Field label="Gender">{GENDER_LABEL[student.gender] || ''}</Field>
                <Field label="Phone">{student.phone}</Field>
                <Field label="Email"><span className="break-all">{student.email}</span></Field>
                <div className="sm:col-span-2"><Field label="Address">{addressLines(student.address)}</Field></div>
              </dl>
            </Card.Body>
          </Card>
        ) : (
          <Card>
            <Card.Header><h2 className="text-sm font-semibold text-slate-900">Personal details</h2></Card.Header>
            <Card.Body>
              <Alert variant="info" message="Your role cannot see this student’s personal details (date of birth, gender, contact and address)." />
            </Card.Body>
          </Card>
        )}
      </div>

      <Card>
        <Card.Header><h2 className="text-sm font-semibold text-slate-900">Record</h2></Card.Header>
        <Card.Body>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Created">{formatDay(student.createdAt)}</Field>
            <Field label="Last updated">{formatDay(student.updatedAt)}</Field>
            {student.archived && <Field label="Archived on">{formatDay(student.archivedAt)}</Field>}
          </dl>
        </Card.Body>
      </Card>
    </div>
  );
};

export default StudentProfile;
