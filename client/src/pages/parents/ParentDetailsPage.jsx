// client/src/pages/parents/ParentDetailsPage.jsx
import React, { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../../layouts';
import { Button, PageTitle } from '../../components/ui';
import { Skeleton, Table, TableHead, TableHeader, TableRow, TableBody, TableCell } from '../../components/data-display';
import { ParentStatusBadge } from '../../components/parents/ParentStatusBadge';
import { getParent, getParentStudents, archiveParent } from '../../services/parentService';

export const ParentDetailsPage = () => {
  const { parentId } = useParams();
  const navigate = useNavigate();
  const [parent, setParent] = useState(null);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        setError(null);
        const [parentRes, studentsRes] = await Promise.all([
          getParent(parentId),
          getParentStudents(parentId).catch(() => ({ data: [] })),
        ]);
        setParent(parentRes.data);
        setStudents(studentsRes.data || []);
      } catch (err) {
        setError(err?.response?.data?.message || err.message || 'Failed to load parent');
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [parentId]);

  const handleArchive = async () => {
    if (!window.confirm('Are you sure you want to archive this parent record?')) return;
    try {
      setArchiving(true);
      await archiveParent(parentId, 'Archived from management UI');
      setParent((prev) => ({ ...prev, status: 'archived' }));
    } catch (err) {
      alert(err?.response?.data?.message || err.message || 'Failed to archive parent');
    } finally {
      setArchiving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      </DashboardLayout>
    );
  }

  if (error || !parent) {
    return (
      <DashboardLayout>
        <div className="p-4 bg-rose-50 text-rose-700 rounded-md">
          {error || 'Parent not found'}
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <PageTitle
            title={[parent.firstName, parent.middleName, parent.lastName].filter(Boolean).join(' ')}
            subtitle={`Parent ID: ${parent.id || parent._id}`}
          />
          <div className="flex gap-2">
            <Link to={`/dashboard/parents/${parentId}/edit`}>
              <Button variant="secondary">Edit</Button>
            </Link>
            {parent.status !== 'archived' && (
              <Button variant="danger" onClick={handleArchive} disabled={archiving}>
                {archiving ? 'Archiving...' : 'Archive'}
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-semibold text-slate-800 text-lg border-b pb-2">Contact Details</h3>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-slate-500 block">Phone</span>
                <span className="font-medium text-slate-900">{parent.phone || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Alternate Phone</span>
                <span className="font-medium text-slate-900">{parent.alternatePhone || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Email</span>
                <span className="font-medium text-slate-900">{parent.email || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Preferred Language</span>
                <span className="font-medium text-slate-900 uppercase">{parent.preferredLanguage || 'EN'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Status</span>
                <ParentStatusBadge status={parent.status} />
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-semibold text-slate-800 text-lg border-b pb-2">Linked Students ({students.length})</h3>
            {students.length === 0 ? (
              <p className="text-sm text-slate-500">No students currently linked to this guardian.</p>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>Student</TableHeader>
                    <TableHeader>Admission #</TableHeader>
                    <TableHeader>Relationship</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {students.map((rel) => {
                    const s = rel.student || rel;
                    return (
                      <TableRow key={rel.id || rel._id || s._id}>
                        <TableCell className="font-medium text-primary-600">
                          <Link to={`/dashboard/students/${s.id || s._id}`}>
                            {[s.firstName, s.lastName].filter(Boolean).join(' ')}
                          </Link>
                        </TableCell>
                        <TableCell>{s.admissionNumber || '—'}</TableCell>
                        <TableCell className="capitalize">{rel.relationship || 'Guardian'}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
};

export default ParentDetailsPage;
