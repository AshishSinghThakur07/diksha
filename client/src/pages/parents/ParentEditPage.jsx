// client/src/pages/parents/ParentEditPage.jsx
import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { Skeleton } from '../../components/data-display';
import { ParentForm } from '../../components/parents/ParentForm';
import { getParent, updateParent } from '../../services/parentService';

export const ParentEditPage = () => {
  const { parentId } = useParams();
  const navigate = useNavigate();
  const [parent, setParent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const loadParent = async () => {
      try {
        setLoading(true);
        const res = await getParent(parentId);
        setParent(res.data);
      } catch (err) {
        setError(err?.response?.data?.message || err.message || 'Failed to load parent');
      } finally {
        setLoading(false);
      }
    };
    loadParent();
  }, [parentId]);

  const handleSubmit = async (formData) => {
    try {
      setSubmitting(true);
      setError(null);
      await updateParent(parentId, formData);
      navigate(`/dashboard/parents/${parentId}`);
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to update parent');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="max-w-3xl mx-auto space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <PageTitle title="Edit Parent / Guardian" subtitle={`Editing parent ID: ${parentId}`} />
        {error && (
          <div className="p-4 bg-rose-50 text-rose-700 rounded-md border border-rose-200">
            {error}
          </div>
        )}
        {parent && (
          <ParentForm
            initialData={parent}
            onSubmit={handleSubmit}
            onCancel={() => navigate(`/dashboard/parents/${parentId}`)}
            isSubmitting={submitting}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default ParentEditPage;
