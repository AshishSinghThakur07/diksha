// client/src/pages/parents/ParentListPage.jsx
import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { SearchInput, Select } from '../../components/forms';
import { Table, TableHead, TableHeader, TableRow, TableBody, TableCell, Badge, EmptyState, Skeleton } from '../../components/data-display';
import { Alert } from '../../components/feedback';
import { ParentStatusBadge } from '../../components/parents/ParentStatusBadge';
import { listParents, describeError } from '../../services/parentService';

export const ParentListPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [parents, setParents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null);

  const search = searchParams.get('search') || '';
  const statusFilter = searchParams.get('status') || '';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const fetchParents = useCallback(async () => {
    try {
      setLoading(true);
      setErrorState(null);
      const data = await listParents({
        search: search || undefined,
        status: statusFilter || undefined,
        page,
        limit: 20,
      });
      setParents(data.parents || []);
      setPagination(data.pagination || { page: 1, pages: 1, total: (data.parents || []).length });
    } catch (err) {
      setErrorState(describeError(err));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page]);

  useEffect(() => {
    fetchParents();
  }, [fetchParents]);

  const updateParams = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setSearchParams(next);
  };

  if (errorState?.kind === 'forbidden') {
    return (
      <DashboardLayout>
        <EmptyState
          headingLevel={2}
          title="Parents are not available for your role"
          description="You do not have permission to view parent records."
          action={<Link to="/dashboard" className="text-sm font-medium text-primary-700 hover:underline">Go to my dashboard</Link>}
        />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <PageTitle title="Parents & Guardians" subtitle="Manage family contacts, guardian links, and portal account bindings" />
          <Link to="/dashboard/parents/new">
            <Button variant="primary">Add Parent</Button>
          </Link>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="w-full sm:w-72">
            <SearchInput
              value={search}
              onChange={(val) => updateParams({ search: val, page: '1' })}
              placeholder="Search by name, phone or email..."
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              value={statusFilter}
              onChange={(e) => updateParams({ status: e.target.value, page: '1' })}
              options={[
                { value: '', label: 'Active Records' },
                { value: 'archived', label: 'Archived' },
              ]}
            />
          </div>
        </div>

        {errorState && (
          <Alert variant="error" title="Could not load parents">
            <p>{errorState.message}</p>
          </Alert>
        )}

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : parents.length === 0 ? (
          <EmptyState
            title="No parents found"
            description={search ? 'No parents match your search criteria.' : 'No parents registered in this institute yet.'}
          />
        ) : (
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Name</TableHeader>
                  <TableHeader>Phone</TableHeader>
                  <TableHeader>Email</TableHeader>
                  <TableHeader>Portal Account</TableHeader>
                  <TableHeader>Status</TableHeader>
                  <TableHeader className="text-right">Actions</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {parents.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium text-slate-900">
                      <Link to={`/dashboard/parents/${p.id}`} className="text-primary-600 hover:underline">
                        {p.fullName || [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ')}
                      </Link>
                    </TableCell>
                    <TableCell>{p.phone || '—'}</TableCell>
                    <TableCell>{p.email || '—'}</TableCell>
                    <TableCell>
                      <Badge variant={p.linked ? 'success' : 'secondary'}>
                        {p.linked ? 'Linked' : 'Not Linked'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <ParentStatusBadge status={p.status} />
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      {!p.archived && (
                        <Link to={`/dashboard/parents/${p.id}/edit`}>
                          <Button variant="secondary" size="sm">Edit</Button>
                        </Link>
                      )}
                      <Link to={`/dashboard/parents/${p.id}`}>
                        <Button variant="ghost" size="sm">View</Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {pagination.pages > 1 && (
              <div className="p-4 border-t border-slate-200 flex justify-between items-center text-sm text-slate-600">
                <span>Page {pagination.page} of {pagination.pages}</span>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pagination.page <= 1}
                    onClick={() => updateParams({ page: String(pagination.page - 1) })}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => updateParams({ page: String(pagination.page + 1) })}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default ParentListPage;
