// client/src/components/assessments/AssessmentPreviewModal.jsx
// Interactive Assessment Paper Preview rendering frozen snapshots safely across all 14 types (Module 29).

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Clock, Lock } from 'lucide-react';
import { Modal } from '../feedback';
import { Button } from '../ui';
import { Switch } from '../forms';
import { Badge } from '../data-display';
import { UnifiedQuestionRenderer } from '../questions/advanced';
import { previewAssessment } from '../../services/assessmentService';
import { ASSESSMENT_STATUS_META, ASSESSMENT_TYPE_META } from '../../utils/assessmentPresentation';

export const AssessmentPreviewModal = ({ isOpen, onClose, assessmentId, allowAnswerKeyToggle = false }) => {
  const [showKey, setShowKey] = useState(false);
  const [responses, setResponses] = useState({});

  const previewQuery = useQuery({
    queryKey: ['assessment-preview', assessmentId, showKey],
    queryFn: () => previewAssessment(assessmentId, allowAnswerKeyToggle && showKey),
    enabled: Boolean(isOpen && assessmentId),
  });

  const assessment = previewQuery.data?.assessment || null;
  const questions = previewQuery.data?.questions || [];
  const includeKey = Boolean(previewQuery.data?.includeAnswerKey);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={assessment ? `Paper Preview — ${assessment.title}` : 'Assessment Preview'}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          {allowAnswerKeyToggle ? (
            <Switch
              label="Reveal Protected Snapshot Answer Keys"
              checked={showKey}
              onChange={(e) => setShowKey(e.target.checked)}
            />
          ) : (
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5" />
              Answer keys are strictly hidden for student/parent view.
            </div>
          )}
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {previewQuery.isLoading || !assessment ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading frozen assessment snapshot...</div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={ASSESSMENT_TYPE_META[assessment.assessmentType]?.badge || 'neutral'}>
                  {ASSESSMENT_TYPE_META[assessment.assessmentType]?.label || assessment.assessmentType}
                </Badge>
                <Badge variant={ASSESSMENT_STATUS_META[assessment.status]?.badge || 'neutral'}>
                  {ASSESSMENT_STATUS_META[assessment.status]?.label || assessment.status}
                </Badge>
                <span className="text-xs font-medium text-slate-600">Rev v{assessment.assessmentVersion}</span>
              </div>
              <div className="flex items-center gap-4 text-xs font-medium text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {assessment.durationMinutes} min
                </span>
                <span>{questions.length} Questions</span>
                <span>Total: {assessment.totalMarks} marks</span>
              </div>
            </div>
            {assessment.instructions && (
              <p className="text-xs text-slate-600 whitespace-pre-line pt-1 border-t border-slate-200/80">
                {assessment.instructions}
              </p>
            )}
          </div>

          {questions.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">No questions have been added to this assessment yet.</p>
          ) : (
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const qKey = String(q.questionId || idx);
                return (
                  <UnifiedQuestionRenderer
                    key={q.assessmentQuestionId || qKey}
                    question={q}
                    questionNumber={idx + 1}
                    totalQuestions={questions.length}
                    value={responses[qKey] || {}}
                    onChange={(id, nextVal) => setResponses((prev) => ({ ...prev, [id]: nextVal }))}
                    onClear={(id) => setResponses((prev) => ({ ...prev, [id]: {} }))}
                    showCorrectKey={includeKey}
                    answerKey={includeKey ? q.answerKey : null}
                    explanation={includeKey ? q.explanation || '' : ''}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
