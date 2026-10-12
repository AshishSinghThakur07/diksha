// client/src/pages/parents/ParentCreatePage.jsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { ParentForm } from '../../components/parents/ParentForm';
import { createParent } from '../../services/parentService';

export const ParentCreatePage = () => {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (formData) => {
    try {
      setSubmitting(true);
      setError(null);
      const res = await createParent(formData);
      const parentId = res.data?.id || res.data?._id;
      navigate(parentId ? `/dashboard/parents/${parentId}` : '/dashboard/parents');
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to create parent');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <PageTitle title="Add Parent / Guardian" subtitle="Register a new family contact in this institute" />
        {error && (
          <div className="p-4 bg-rose-50 text-rose-700 rounded-md border border-rose-200">
            {error}
          </div>
        )}
        <ParentForm
          onSubmit={handleSubmit}
          onCancel={() => navigate('/dashboard/parents')}
          isSubmitting={submitting}
        />
      </div>
    </DashboardLayout>
  );
};

export default ParentCreatePage;
