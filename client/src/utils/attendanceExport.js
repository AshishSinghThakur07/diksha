// client/src/utils/attendanceExport.js
// Pure CSV and PDF generation helpers for Attendance Management (unit-testable in Node without DOM/Axios).

export const formatAttendancePercentage = (value) =>
  value === null || value === undefined ? '—' : `${value}%`;

export const getTodayDateKey = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const getCurrentMonthKey = () => getTodayDateKey().slice(0, 7);

export const buildAttendanceCsvString = (rows = []) => {
  const header = ['Date', 'Batch', 'Branch', 'Academic Session', 'Subject', 'Teacher', 'Admission No', 'Student', 'Status', 'Remarks'];
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csvRows = rows.map((r) => [
    r.dateKey || '',
    r.batch ? `${r.batch.name} (${r.batch.batchCode})` : '',
    r.branch ? r.branch.name : '',
    r.academicSession ? r.academicSession.name : '',
    r.subject ? r.subject.name : '',
    r.teacher ? r.teacher.fullName : '',
    r.student?.admissionNumber || '',
    r.student?.fullName || '',
    r.status || '',
    r.remarks || '',
  ]);
  return [header, ...csvRows].map((row) => row.map(escape).join(',')).join('\n');
};

const pdfEscape = (text) =>
  String(text ?? '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const chunkLines = (lines, perPage = 44) => {
  const pages = [];
  for (let i = 0; i < lines.length; i += perPage) {
    pages.push(lines.slice(i, i + perPage));
  }
  return pages.length ? pages : [['No attendance records.']];
};

const buildPdfDocument = (lines) => {
  const linePages = chunkLines(lines, 44);
  const objects = [];
  objects.push('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n');
  const pageIds = linePages.map((_, idx) => 4 + idx * 2);
  objects.push(`2 0 obj << /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >> endobj\n`);
  objects.push('3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj\n');

  linePages.forEach((pageLines, idx) => {
    const pageObjId = 4 + idx * 2;
    const contentObjId = 5 + idx * 2;
    const textCommands = pageLines
      .map((line, lineIdx) => {
        const y = 790 - lineIdx * 16;
        return `BT /F1 9 Tf 36 ${y} Td (${pdfEscape(line)}) Tj ET`;
      })
      .join('\n');
    objects.push(
      `${pageObjId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >> endobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj << /Length ${textCommands.length} >> stream\n${textCommands}\nendstream endobj\n`
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return pdf;
};

export const buildAttendancePdfBytes = ({
  title = 'DIKSHA Attendance Report',
  summary = null,
  rows = [],
} = {}) => {
  const lines = [
    title,
    `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
  ];
  if (summary) {
    lines.push(
      `Rate: ${summary.attendancePercentage ?? '-'}% | Marked: ${summary.markedCount ?? 0} | Present: ${summary.presentCount ?? 0} | Absent: ${summary.absentCount ?? 0} | Late: ${summary.lateCount ?? 0} | Leave: ${summary.leaveCount ?? 0}`
    );
  }
  lines.push('------------------------------------------------------------------------------------------');
  lines.push('Date       | Student (Adm No)            | Batch              | Status  | Remarks');
  lines.push('------------------------------------------------------------------------------------------');
  for (const r of rows) {
    const stu = `${r.student?.fullName || r.studentId || ''} (${r.student?.admissionNumber || '-'})`.slice(0, 27).padEnd(27);
    const batch = (r.batch ? `${r.batch.name}` : '-').slice(0, 18).padEnd(18);
    const st = String(r.status || '').toUpperCase().slice(0, 7).padEnd(7);
    const rem = String(r.remarks || '').slice(0, 24);
    lines.push(`${(r.dateKey || '').padEnd(10)} | ${stu} | ${batch} | ${st} | ${rem}`);
  }
  return buildPdfDocument(lines);
};

export const buildAnalyticsReportCsvString = ({ columns = [], rows = [] } = {}) => {
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = columns.map((c) => c.label);
  const body = rows.map((row) => columns.map((c) => row[c.key] ?? ''));
  return [header, ...body].map((r) => r.map(escape).join(',')).join('\n');
};

export const buildAnalyticsReportPdfBytes = ({
  title = 'DIKSHA Attendance Analytics Report',
  subtitle = '',
  columns = [],
  rows = [],
} = {}) => {
  const lines = [
    title,
    ...(subtitle ? [subtitle] : []),
    `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC | Rows: ${rows.length}`,
    '------------------------------------------------------------------------------------------',
    columns.map((c) => String(c.label).slice(0, 15).padEnd(15)).join(' | '),
    '------------------------------------------------------------------------------------------',
    ...rows.map((row) =>
      columns.map((c) => String(row[c.key] ?? '-').slice(0, 15).padEnd(15)).join(' | ')
    ),
  ];
  return buildPdfDocument(lines);
};
