// client/src/pages/parents/ParentListPage.jsx
import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { SearchInput } from '../../components/forms';
import { Table, TableHead, TableHeader, TableRow, TableBody, TableCell, EmptyState, Skeleton } from '../../components/data-display';
import { ParentStatusBadge } from '../../components/parents/ParentStatusBadge';
import { listParents } from '../../services/parentService';

export const ParentListPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [parents, setParents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const search = searchParams.get('search') || '';
  const page = parseInt(searchParams.get('page') || '1', 10);

  const fetchParents = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await listParents({ search, page, limit: 20 });
      setParents(data.data || []);
      setPagination(data.pagination || { page: 1, pages: 1, total: (data.data || []).length });
    } catch (err) {
      setError(err?.response?.data?.message || err.message || 'Failed to load parents');
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    fetchParents();
  }, [fetchParents]);

  const handleSearch = (val) => {
    setSearchParams({ search: val, page: '1' });
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <PageTitle title="Parents & Guardians" subtitle="Manage family contacts and guardian relationships" />
          <Link to="/dashboard/parents/new">
            <Button variant="primary">Add Parent</Button>
          </Link>
        </div>

        <div className="flex gap-4">
          <div className="w-full sm:w-72">
            <SearchInput
              value={search}
              onChange={handleSearch}
              placeholder="Search by name, phone or email..."
            />
          </div>
        </div>

        {error && (
          <div className="p-4 bg-rose-50 text-rose-700 rounded-md border border-rose-200">
            {error}
          </div>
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
                  <TableHeader>Status</TableHeader>
                  <TableHeader className="text-right">Actions</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {parents.map((p) => (
                  <TableRow key={p.id || p._id}>
                    <TableCell className="font-medium text-slate-900">
                      <Link to={`/dashboard/parents/${p.id || p._id}`} className="text-primary-600 hover:underline">
                        {[p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ')}
                      </Link>
                    </TableCell>
                    <TableCell>{p.phone || p.alternatePhone || '—'}</TableCell>
                    <TableCell>{p.email || '—'}</TableCell>
                    <TableCell>
                      <ParentStatusBadge status={p.status} />
                    </TableCell>
                    <TableCell className="text-right space-x-2">
                      <Link to={`/dashboard/parents/${p.id || p._id}/edit`}>
                        <Button variant="secondary" size="sm">Edit</Button>
                      </Link>
                      <Link to={`/dashboard/parents/${p.id || p._id}`}>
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
                    onClick={() => setSearchParams({ search, page: String(pagination.page - 1) })}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => setSearchParams({ search, page: String(pagination.page + 1) })}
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
