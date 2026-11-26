// client/src/pages/parents/ParentEditPage.jsx
import React, { useEffect, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { PageTitle } from '../../components/ui';
import { EmptyState, Skeleton } from '../../components/data-display';
import { Alert, useToast } from '../../components/feedback';
import { ParentForm } from '../../components/parents/ParentForm';
import { getParent, updateParent, describeError } from '../../services/parentService';

export const ParentEditPage = () => {
  const { parentId } = useParams();
  const navigate = useNavigate();
  const { addToast } = useToast();
  const [parent, setParent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    const loadParent = async () => {
      try {
        setLoading(true);
        setLoadError(null);
        const data = await getParent(parentId);
        setParent(data);
      } catch (err) {
        setLoadError(describeError(err));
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
      setFieldErrors({});
      await updateParent(parentId, formData);
      addToast('Parent record updated.', 'success');
      navigate(`/dashboard/parents/${parentId}`);
    } catch (err) {
      const parsed = describeError(err);
      setError(parsed.message);
      setFieldErrors(parsed.fieldErrors || {});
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

  if (loadError?.kind === 'notFound') {
    return (
      <DashboardLayout>
        <EmptyState
          headingLevel={2}
          title="Parent not found"
          description="This parent record does not exist or belongs to another institute."
          action={<Link to="/dashboard/parents" className="text-sm font-medium text-primary-700 hover:underline">Back to parents</Link>}
        />
      </DashboardLayout>
    );
  }

  if (loadError) {
    return (
      <DashboardLayout>
        <Alert variant="error" title="Could not load parent">
          <p>{loadError.message}</p>
        </Alert>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
          <Link to="/dashboard/parents" className="hover:text-primary-700 hover:underline">Parents</Link>
          <span aria-hidden="true"> / </span>
          <Link to={`/dashboard/parents/${parentId}`} className="hover:text-primary-700 hover:underline">
            {parent?.fullName || 'Parent'}
          </Link>
          <span aria-hidden="true"> / </span>
          <span aria-current="page">Edit</span>
        </nav>

        <PageTitle title="Edit Parent / Guardian" subtitle={parent?.fullName || ''} />

        {parent?.archived && (
          <Alert variant="warning">
            This parent record is archived and read-only.
          </Alert>
        )}
        {error && <Alert variant="error">{error}</Alert>}

        {parent && !parent.archived && (
          <ParentForm
            initialData={parent}
            onSubmit={handleSubmit}
            onCancel={() => navigate(`/dashboard/parents/${parentId}`)}
            isSubmitting={submitting}
            fieldErrors={fieldErrors}
          />
        )}
      </div>
    </DashboardLayout>
  );
};

export default ParentEditPage;
