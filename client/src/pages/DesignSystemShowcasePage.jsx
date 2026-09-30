// client/src/pages/DesignSystemShowcasePage.jsx
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, IconButton, ButtonGroup } from '../components/ui';
import { PageTitle, SectionTitle, Text, Label, Caption } from '../components/ui';
import { Container, Card, Panel, Section } from '../components/ui';
import { Input, PasswordInput, SearchInput, Textarea, Select, Checkbox, Radio, Switch, DateInput, NumberInput, FileInput } from '../components/forms';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../components/data-display/Table';
import { Badge, StatusBadge } from '../components/data-display/Badges';
import { Avatar, AvatarGroup } from '../components/data-display/Avatar';
import { EmptyState, Skeleton, Divider } from '../components/data-display/FeedbackDisplay';
import { StatCard, ProgressBar, ProgressCircle } from '../components/data-display/StatCards';
import { Alert } from '../components/feedback/Alert';
import { Modal, ConfirmationDialog } from '../components/feedback/Modal';
import { Drawer } from '../components/feedback/Drawer';
import { Tooltip, Popover, Dropdown } from '../components/feedback/Overlays';
import { useToast } from '../components/feedback/Toast';

export const DesignSystemShowcasePage = () => {
  const toast = useToast();

  // Interactive Modal / Drawer / Dialog state
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Form states
  const [switchChecked, setSwitchChecked] = useState(true);
  const [checkboxChecked, setCheckboxChecked] = useState(true);
  const [radioSelected, setRadioSelected] = useState('option1');
  const [searchVal, setSearchVal] = useState('Mathematics Batch A');
  const [progressVal, setProgressVal] = useState(68);

  const dropdownItems = [
    { label: 'View Profile', onClick: () => toast.info('Navigating to profile...') },
    { label: 'Edit Settings', onClick: () => toast.info('Settings clicked') },
    { divider: true },
    { label: 'Deactivate User', danger: true, onClick: () => toast.error('User deactivated') },
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Top Banner / Breadcrumb */}
      <div className="bg-white border-b border-slate-200 py-4 sticky top-0 z-20 shadow-sm backdrop-blur-md bg-white/90">
        <Container size="default">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link to="/" className="text-xl font-extrabold text-primary-700 tracking-tight">DIKSHA</Link>
              <span className="text-slate-300">/</span>
              <span className="text-sm font-semibold text-slate-800">Design System & Component Showcase</span>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/dashboard">
                <Button size="sm" variant="outline">Back to Dashboard</Button>
              </Link>
            </div>
          </div>
        </Container>
      </div>

      <Container size="default" className="mt-8">
        <PageTitle
          subtitle="Reference implementation of all standardized MERN UI tokens, patterns, and components."
          actions={
            <Button
              size="sm"
              variant="primary"
              onClick={() => toast.success('Design tokens synchronized!')}
            >
              Test Toast Trigger
            </Button>
          }
        >
          DIKSHA Design System
        </PageTitle>

        {/* 1. COLOR TOKENS */}
        <Section>
          <SectionTitle subtitle="Core DIKSHA navy platform palette and dynamic tenant brand variables.">
            1. Colors & Branding
          </SectionTitle>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {[
              { name: 'Primary 50', bg: 'bg-primary-50', text: 'text-slate-900', hex: '#eff6ff' },
              { name: 'Primary 100', bg: 'bg-primary-100', text: 'text-slate-900', hex: '#dbeafe' },
              { name: 'Primary 500', bg: 'bg-primary-500', text: 'text-white', hex: '#3b82f6' },
              { name: 'Primary 600', bg: 'bg-primary-600', text: 'text-white', hex: '#2563eb' },
              { name: 'Primary 700', bg: 'bg-primary-700', text: 'text-white', hex: '#1d4ed8' },
              { name: 'Primary 800', bg: 'bg-primary-800', text: 'text-white', hex: '#1e40af' },
              { name: 'Success 500', bg: 'bg-green-500', text: 'text-white', hex: '#22c55e' },
              { name: 'Warning 500', bg: 'bg-amber-500', text: 'text-white', hex: '#f59e0b' },
              { name: 'Error 500', bg: 'bg-red-500', text: 'text-white', hex: '#ef4444' },
              { name: 'Slate 100', bg: 'bg-slate-100', text: 'text-slate-900', hex: '#f1f5f9' },
              { name: 'Slate 500', bg: 'bg-slate-500', text: 'text-white', hex: '#64748b' },
              { name: 'Slate 900', bg: 'bg-slate-900', text: 'text-white', hex: '#0f172a' },
            ].map((col) => (
              <div key={col.name} className="rounded-xl border border-slate-200 overflow-hidden bg-white shadow-card">
                <div className={`h-16 ${col.bg} flex items-end p-2`}>
                  <span className={`text-[10px] font-mono font-bold ${col.text}`}>{col.hex}</span>
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-semibold text-slate-800">{col.name}</p>
                </div>
              </div>
            ))}
          </div>
        </Section>

        {/* 2. TYPOGRAPHY */}
        <Section>
          <SectionTitle subtitle="Accessible hierarchical typography scale designed with Inter.">
            2. Typography
          </SectionTitle>
          <Card className="p-6 space-y-4">
            <div>
              <Caption>Display / 40px Bold</Caption>
              <Text variant="display">Empowering Indian Coaching Institutes</Text>
            </div>
            <div>
              <Caption>H1 / 32px Bold</Caption>
              <h1 className="text-3xl font-bold text-slate-900">Institute Administration Portal</h1>
            </div>
            <div>
              <Caption>H2 / 24px Semibold</Caption>
              <h2 className="text-2xl font-semibold text-slate-900">Class 12th JEE Main Advanced Batch</h2>
            </div>
            <div>
              <Caption>H3 / 20px Semibold</Caption>
              <h3 className="text-xl font-semibold text-slate-900">Student Attendance & Performance</h3>
            </div>
            <div>
              <Caption>Body Large / 18px</Caption>
              <Text variant="lead">Every coaching center deserves modern SaaS infrastructure with real-time analytics.</Text>
            </div>
            <div>
              <Caption>Body Regular / 16px</Caption>
              <Text variant="body">Manage batches, automate monthly fee installments, generate marksheets, and communicate with parents seamlessly.</Text>
            </div>
            <div>
              <Caption>Code / Monospace</Caption>
              <Text variant="code">const student = await User.findById(req.params.id);</Text>
            </div>
          </Card>
        </Section>

        {/* 3. BUTTONS */}
        <Section>
          <SectionTitle subtitle="Standardized buttons, icon buttons, sizes, and interactive states.">
            3. Buttons & Actions
          </SectionTitle>
          <Card className="p-6 space-y-6">
            <div>
              <Label>Variants</Label>
              <div className="flex flex-wrap gap-3 mt-2">
                <Button variant="primary">Primary</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="danger">Danger</Button>
                <Button variant="success">Success</Button>
              </div>
            </div>

            <div>
              <Label>Sizes</Label>
              <div className="flex flex-wrap items-center gap-3 mt-2">
                <Button size="sm">Small (32px)</Button>
                <Button size="md">Medium (40px)</Button>
                <Button size="lg">Large (44px touch)</Button>
              </div>
            </div>

            <div>
              <Label>States (Loading & Disabled)</Label>
              <div className="flex flex-wrap gap-3 mt-2">
                <Button isLoading>Processing</Button>
                <Button disabled>Disabled Action</Button>
                <IconButton
                  ariaLabel="Add item"
                  variant="primary"
                  icon={
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                  }
                />
                <ButtonGroup>
                  <Button variant="secondary" size="sm">Day</Button>
                  <Button variant="primary" size="sm">Week</Button>
                  <Button variant="secondary" size="sm">Month</Button>
                </ButtonGroup>
              </div>
            </div>
          </Card>
        </Section>

        {/* 4. FORM COMPONENTS */}
        <Section>
          <SectionTitle subtitle="Accessible form controls with states, icons, helpers, and validation errors.">
            4. Form Controls
          </SectionTitle>
          <Card className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Input
                label="Student Full Name"
                placeholder="Rahul Sharma"
                required
                helperText="Enter name as per Aadhaar or official records."
              />

              <Input
                label="Email Address (Validation Error)"
                placeholder="rahul@example.com"
                defaultValue="invalid-email-format"
                error="Please enter a valid email address."
              />

              <PasswordInput
                label="Password"
                placeholder="Enter secure password"
                defaultValue="SecretPassword123"
              />

              <SearchInput
                label="Search Batches"
                value={searchVal}
                onChange={(e) => setSearchVal(e.target.value)}
                onClear={() => setSearchVal('')}
              />

              <Select
                label="Target Exam"
                options={[
                  { value: 'jee', label: 'JEE (Main & Advanced)' },
                  { value: 'neet', label: 'NEET Medical' },
                  { value: 'cbse', label: 'CBSE Board 10th & 12th' },
                ]}
              />

              <DateInput
                label="Batch Start Date"
                defaultValue="2026-10-01"
              />

              <NumberInput
                label="Monthly Tuition Fee (₹)"
                defaultValue={4500}
                min={0}
                step={500}
              />

              <FileInput
                label="Upload Student Photo"
                accept="image/*"
                helperText="PNG or JPG, maximum 2MB"
              />

              <div className="md:col-span-2">
                <Textarea
                  label="Teacher Remarks / Notes"
                  placeholder="Provide guidance regarding student progress..."
                  rows={3}
                />
              </div>

              <div className="md:col-span-2 flex flex-wrap gap-8 pt-2">
                <Checkbox
                  label="SMS Notifications"
                  description="Send SMS alerts for fee dues & attendance"
                  checked={checkboxChecked}
                  onChange={(e) => setCheckboxChecked(e.target.checked)}
                />

                <div className="space-y-1">
                  <Radio
                    id="opt1"
                    name="batchTiming"
                    label="Morning Shift"
                    checked={radioSelected === 'option1'}
                    onChange={() => setRadioSelected('option1')}
                  />
                  <Radio
                    id="opt2"
                    name="batchTiming"
                    label="Evening Shift"
                    checked={radioSelected === 'option2'}
                    onChange={() => setRadioSelected('option2')}
                  />
                </div>

                <Switch
                  label="Active Enrollment"
                  description="Toggle student batch access"
                  checked={switchChecked}
                  onChange={setSwitchChecked}
                />
              </div>
            </div>
          </Card>
        </Section>

        {/* 5. DATA DISPLAY */}
        <Section>
          <SectionTitle subtitle="Metrics, badges, avatars, and tabular data presentations.">
            5. Data Display
          </SectionTitle>

          {/* Metric cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard
              title="Total Students"
              value="842"
              subtitle="Enrolled across all branches"
              trend={{ value: '+14% this month', isPositive: true }}
              icon="🎓"
            />
            <StatCard
              title="Active Batches"
              value="28"
              subtitle="Current academic session"
              icon="📚"
            />
            <StatCard
              title="Fee Collected"
              value="₹14.2L"
              subtitle="October installment"
              trend={{ value: '+8% vs target', isPositive: true }}
              icon="💰"
            />
            <StatCard
              title="Avg Attendance"
              value="91.4%"
              subtitle="Last 30 days"
              icon="✅"
            />
          </div>

          {/* Badges, Avatars, Progress */}
          <Card className="p-6 mb-6 space-y-6">
            <div>
              <Label>Badges & Status Indicators</Label>
              <div className="flex flex-wrap gap-2.5 mt-2">
                <StatusBadge status="active" />
                <StatusBadge status="pending" />
                <StatusBadge status="trial" />
                <StatusBadge status="suspended" />
                <StatusBadge status="inactive" />
                <Badge variant="primary" dot>JEE Batch</Badge>
                <Badge variant="info">Room 204</Badge>
                <Badge variant="warning">Fee Pending</Badge>
              </div>
            </div>

            <div>
              <Label>Avatars & Groups</Label>
              <div className="flex items-center gap-6 mt-2">
                <Avatar name="Aarav Sharma" size="sm" status="online" />
                <Avatar name="Pooja Patel" size="md" status="busy" />
                <Avatar name="Vikram Singh" size="lg" status="offline" />
                <AvatarGroup max={3}>
                  <Avatar name="Kunal Verma" />
                  <Avatar name="Neha Gupta" />
                  <Avatar name="Rohan Das" />
                  <Avatar name="Sunil Rao" />
                  <Avatar name="Deepak Jain" />
                </AvatarGroup>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              <div>
                <ProgressBar
                  value={progressVal}
                  label="Course Syllabus Completion"
                  showValue
                  color="primary"
                />
              </div>
              <div className="flex items-center gap-4">
                <ProgressCircle value={85} label="85%" />
                <div>
                  <p className="text-xs font-semibold text-slate-800">Biometric Attendance Rate</p>
                  <p className="text-xs text-slate-500">Above institute target (80%)</p>
                </div>
              </div>
            </div>
          </Card>

          {/* Table */}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Batch</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Attendance</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                { name: 'Aman Yadav', email: 'aman@example.com', batch: 'JEE 2026 Batch A', status: 'active', att: 94 },
                { name: 'Priya Joshi', email: 'priya@example.com', batch: 'NEET Medical Crash', status: 'active', att: 88 },
                { name: 'Harsh Vardhan', email: 'harsh@example.com', batch: 'Foundation 10th', status: 'pending', att: 72 },
              ].map((row, idx) => (
                <TableRow key={idx}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar name={row.name} size="sm" />
                      <div>
                        <p className="font-semibold text-slate-900 text-xs sm:text-sm">{row.name}</p>
                        <p className="text-xs text-slate-400">{row.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-medium">{row.batch}</TableCell>
                  <TableCell><StatusBadge status={row.status} /></TableCell>
                  <TableCell><span className="font-semibold text-slate-700">{row.att}%</span></TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="ghost">Manage</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        {/* 6. FEEDBACK & OVERLAYS */}
        <Section>
          <SectionTitle subtitle="Alerts, overlays, confirmation dialogs, slide-out drawers, and notifications.">
            6. Feedback & Overlays
          </SectionTitle>

          <div className="space-y-4 mb-6">
            <Alert variant="info" title="System Maintenance Notice" onClose={() => {}}>
              DIKSHA weekly database backups occur every Sunday at 02:00 AM IST.
            </Alert>
            <Alert variant="success" title="Payment Verified" onClose={() => {}}>
              Installment #4 received via UPI. Auto-receipt dispatched to parent.
            </Alert>
            <Alert variant="warning" title="Document Pending" onClose={() => {}}>
              Student transfer certificate has not been verified yet.
            </Alert>
            <Alert variant="error" title="Batch Capacity Reached" onClose={() => {}}>
              Maximum enrollment limit (60 students) reached for Class 11th Chemistry.
            </Alert>
          </div>

          <Card className="p-6">
            <Label>Interactive Overlays</Label>
            <div className="flex flex-wrap items-center gap-4 mt-3">
              <Button variant="primary" onClick={() => setModalOpen(true)}>
                Open Dialog Modal
              </Button>
              <Button variant="outline" onClick={() => setDrawerOpen(true)}>
                Open Slideout Drawer
              </Button>
              <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                Open Confirmation Dialog
              </Button>
              <Dropdown
                align="left"
                trigger={<Button variant="secondary">Actions Dropdown ▾</Button>}
                items={dropdownItems}
              />
              <Tooltip content="Tooltip showing helpful info">
                <Button variant="ghost">Hover for Tooltip</Button>
              </Tooltip>
            </div>
          </Card>
        </Section>

        {/* 7. EMPTY & SKELETON STATES */}
        <Section>
          <SectionTitle subtitle="States for loading, zero-data scenarios, and placeholders.">
            7. Empty States & Skeletons
          </SectionTitle>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <EmptyState
              title="No tests scheduled"
              description="No upcoming mock tests or quizzes created for this batch yet."
              action={<Button size="sm">Create First Assessment</Button>}
            />
            <Card className="p-6 space-y-3">
              <Label>Skeleton Placeholders</Label>
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-16 w-full rounded-xl" />
              <Skeleton className="h-8 w-1/3 rounded-lg" />
            </Card>
          </div>
        </Section>
      </Container>

      {/* Modal Demo */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Institute Batch Configuration"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { setModalOpen(false); toast.success('Batch settings saved!'); }}>Save Settings</Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 mb-4">
          Configure maximum students, room assignment, and faculty lead for this batch.
        </p>
        <Input label="Batch Name" defaultValue="Class 12 Physics Olympiad" />
      </Modal>

      {/* Confirmation Dialog Demo */}
      <ConfirmationDialog
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          toast.error('Record deleted successfully');
        }}
        title="Delete Assessment Record?"
        message="Are you sure you want to permanently delete this test record? This action cannot be undone."
        confirmText="Yes, Delete Record"
        isDangerous
      />

      {/* Drawer Demo */}
      <Drawer
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Student Profile Details"
        size="md"
      >
        <div className="space-y-4">
          <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <Avatar name="Rahul Sharma" size="lg" status="online" />
            <div>
              <h4 className="font-semibold text-slate-900">Rahul Sharma</h4>
              <p className="text-xs text-slate-500">Roll: #2026-B1-042</p>
              <StatusBadge status="active" className="mt-1" />
            </div>
          </div>
          <Input label="Father's Phone" defaultValue="+91 98765 43210" disabled />
          <Input label="Assigned Branch" defaultValue="Main Campus (Delhi)" disabled />
          <Button variant="outline" className="w-full" onClick={() => setDrawerOpen(false)}>
            Close Drawer
          </Button>
        </div>
      </Drawer>
    </div>
  );
};

export default DesignSystemShowcasePage;
