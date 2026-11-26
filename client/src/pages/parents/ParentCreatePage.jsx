// client/src/pages/parents/ParentCreatePage.jsx
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { Alert, useToast } from '../../components/feedback';
import { ParentForm } from '../../components/parents/ParentForm';
import { createParent, describeError } from '../../services/parentService';

export const ParentCreatePage = () => {
  const navigate = useNavigate();
  const { addToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const handleSubmit = async (formData) => {
    try {
      setSubmitting(true);
      setError(null);
      setFieldErrors({});
      const parent = await createParent(formData);
      addToast('Parent record created.', 'success');
      navigate(parent?.id ? `/dashboard/parents/${parent.id}` : '/dashboard/parents');
    } catch (err) {
      const parsed = describeError(err);
      setError(parsed.message);
      setFieldErrors(parsed.fieldErrors || {});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
          <Link to="/dashboard/parents" className="hover:text-primary-700 hover:underline">Parents</Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">New Parent</span>
        </nav>

        <PageTitle title="Add Parent / Guardian" subtitle="Register a new family contact in this institute" />

        {error && <Alert variant="error">{error}</Alert>}

        <ParentForm
          onSubmit={handleSubmit}
          onCancel={() => navigate('/dashboard/parents')}
          isSubmitting={submitting}
          fieldErrors={fieldErrors}
        />
      </div>
    </DashboardLayout>
  );
};

export default ParentCreatePage;
