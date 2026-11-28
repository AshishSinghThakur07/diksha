// client/src/components/questionBank/BulkImportExportModal.jsx
// Validated Bulk Import (.csv / .json with Dry-Run preview) and Filtered Export Modal (Module 26).

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Alert, Modal, useToast } from '../feedback';
import { Button, Tabs } from '../ui';
import { Select, Switch } from '../forms';
import {
  bulkImportQuestionsFile,
  describeError,
  exportQuestionsFile,
} from '../../services/questionBankService';

const CSV_TEMPLATE = [
  'questionType,questionText,optionA,optionB,optionC,optionD,correctOptions,explanation,difficulty,marks,negativeMarks,subjectCode,tags,status',
  'single_choice,"What is the SI unit of pressure?",Newton,Pascal,Joule,Watt,B,"1 Pascal = 1 N/m^2.",easy,4,1,PHY,"physics;mechanics",published',
  'true_false,"Sound waves travel faster in solids than in air.",True,False,,,opt_true,"Solids have higher elasticity.",medium,1,0,PHY,"waves;sound",draft',
].join('\n');

export const BulkImportExportModal = ({
  isOpen,
  onClose,
  initialTab = 'import',
  meta = {},
  activeFilters = {},
}) => {
  const [tab, setTab] = useState(initialTab);
  const [selectedFile, setSelectedFile] = useState(null);
  const [duplicateMode, setDuplicateMode] = useState('skip');
  const [defaultStatus, setDefaultStatus] = useState('draft');
  const [questionBankId, setQuestionBankId] = useState('');
  const [dryRun, setDryRun] = useState(true);
  const [importResult, setImportResult] = useState(null);
  const [exportFormat, setExportFormat] = useState('json');
  const [includeAnswerKey, setIncludeAnswerKey] = useState(true);

  const queryClient = useQueryClient();
  const toast = useToast();

  const importMutation = useMutation({
    mutationFn: () => {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('duplicateMode', duplicateMode);
      formData.append('defaultStatus', defaultStatus);
      if (questionBankId) formData.append('questionBankId', questionBankId);
      formData.append('dryRun', String(dryRun));
      return bulkImportQuestionsFile(formData);
    },
    onSuccess: (data) => {
      setImportResult(data);
      if (!data.dryRun) {
        queryClient.invalidateQueries({ queryKey: ['questions'] });
        queryClient.invalidateQueries({ queryKey: ['question-summary'] });
        queryClient.invalidateQueries({ queryKey: ['question-banks'] });
        queryClient.invalidateQueries({ queryKey: ['question-bank-meta'] });
        toast.success(`Imported ${data.importedCount} question(s).`);
      } else {
        toast.success(`Dry-run complete: ${data.validCount} valid row(s) ready to import.`);
      }
    },
    onError: (err) => {
      const msg = describeError(err, 'Bulk import failed.');
      toast.error(msg);
      const errData = err?.response?.data?.details;
      if (errData) {
        setImportResult({ dryRun, failedCount: errData.errors?.length || 0, errors: errData.errors || [], duplicates: errData.duplicates || [] });
      }
    },
  });

  const exportMutation = useMutation({
    mutationFn: () =>
      exportQuestionsFile({
        ...activeFilters,
        format: exportFormat,
        includeAnswerKey,
      }),
    onSuccess: () => {
      toast.success(`Exported filtered questions as ${exportFormat.toUpperCase()}.`);
      onClose();
    },
    onError: (err) => toast.error(describeError(err, 'Failed to export questions.')),
  });

  const handleDownloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'diksha-question-import-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="Bulk Question Import & Export"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
          {tab === 'import' ? (
            <Button
              type="button"
              disabled={!selectedFile}
              loading={importMutation.isPending}
              onClick={() => importMutation.mutate()}
            >
              <Upload className="w-4 h-4 mr-1.5" />
              {dryRun ? 'Run Validation Dry-Run' : 'Import Questions'}
            </Button>
          ) : (
            <Button
              type="button"
              loading={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              <Download className="w-4 h-4 mr-1.5" />
              Download Export ({exportFormat.toUpperCase()})
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'import', label: 'Bulk Import (.csv / .json)' },
            { id: 'export', label: 'Export Questions' },
          ]}
        />

        {tab === 'import' ? (
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
              <span>Max 200 questions & 1 MB per batch. Academic subjectCode / courseCode values resolve automatically.</span>
              <Button type="button" variant="secondary" size="sm" onClick={handleDownloadTemplate}>
                <FileSpreadsheet className="w-3.5 h-3.5 mr-1" />
                CSV Template
              </Button>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1.5">
                Select `.csv` or `.json` Question File
              </label>
              <input
                type="file"
                accept=".csv,.json,text/csv,application/json"
                onChange={(e) => {
                  setSelectedFile(e.target.files?.[0] || null);
                  setImportResult(null);
                }}
                className="block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select label="Duplicate Handling" placeholder="" value={duplicateMode} onChange={(e) => setDuplicateMode(e.target.value)}>
                <option value="skip">Skip Duplicates</option>
                <option value="fail">Abort on Any Duplicate</option>
                <option value="allow">Allow Duplicates</option>
              </Select>

              <Select label="Default Status" placeholder="" value={defaultStatus} onChange={(e) => setDefaultStatus(e.target.value)}>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </Select>

              <Select label="Target Collection (Optional)" placeholder="" value={questionBankId} onChange={(e) => setQuestionBankId(e.target.value)}>
                <option value="">Master Repository Only</option>
                {(meta.questionBanks || []).map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>

            <Switch
              label="Dry-Run Mode (validate rows and detect duplicates without writing to database)"
              checked={dryRun}
              onChange={(e) => setDryRun(e.target.checked)}
            />

            {importResult && (
              <Alert
                variant={importResult.failedCount > 0 ? 'warning' : 'success'}
                title={importResult.dryRun ? 'Dry-Run Summary' : 'Import Summary'}
              >
                <div className="space-y-1.5 text-xs">
                  {importResult.dryRun ? (
                    <p>
                      Valid: <strong>{importResult.validCount ?? 0}</strong> • Skipped duplicates:{' '}
                      <strong>{importResult.skippedDuplicatesCount ?? 0}</strong> • Row errors:{' '}
                      <strong>{importResult.failedCount ?? 0}</strong>
                    </p>
                  ) : (
                    <p>
                      Imported: <strong>{importResult.importedCount ?? 0}</strong> • Skipped duplicates:{' '}
                      <strong>{importResult.skippedCount ?? 0}</strong> • Failed rows:{' '}
                      <strong>{importResult.failedCount ?? 0}</strong>
                    </p>
                  )}
                  {importResult.errors?.length > 0 && (
                    <ul className="list-disc pl-4 max-h-32 overflow-y-auto text-red-700">
                      {importResult.errors.slice(0, 10).map((err, i) => (
                        <li key={i}>
                          Row {err.rowNumber}: {err.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Alert>
            )}
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            <Alert variant="info" title="Filtered Question Export">
              Exports match your active question bank filters and role permissions (up to 500 questions per export). CSV cells are sanitized against spreadsheet formula injection.
            </Alert>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select label="Export Format" placeholder="" value={exportFormat} onChange={(e) => setExportFormat(e.target.value)}>
                <option value="json">Structured JSON (.json)</option>
                <option value="csv">Spreadsheet CSV (.csv)</option>
              </Select>
            </div>

            <Switch
              label="Include Protected Answer Keys & Explanations"
              checked={includeAnswerKey}
              onChange={(e) => setIncludeAnswerKey(e.target.checked)}
            />
          </div>
        )}
      </div>
    </Modal>
  );
};
