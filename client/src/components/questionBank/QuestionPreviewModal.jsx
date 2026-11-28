// client/src/components/questionBank/QuestionPreviewModal.jsx
// Interactive Question Preview Modal supporting ALL 14 Question Types (Modules 26–28) via UnifiedQuestionRenderer.

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { Modal } from '../feedback';
import { Button } from '../ui';
import { Switch } from '../forms';
import { UnifiedQuestionRenderer } from '../questions/advanced';
import { previewQuestion } from '../../services/questionBankService';

export const QuestionPreviewModal = ({ isOpen, onClose, questionId }) => {
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [simResponses, setSimResponses] = useState({});

  const { data, isLoading } = useQuery({
    queryKey: ['question-preview', questionId, showAnswerKey],
    queryFn: () => previewQuestion(questionId, showAnswerKey),
    enabled: Boolean(isOpen && questionId),
  });

  const question = data?.question || null;
  const qKey = question ? String(question._id || question.questionId) : '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title="Question Preview"
      footer={
        <div className="flex items-center justify-between w-full">
          <Switch
            label="Reveal Protected Answer Key & Explanation"
            checked={showAnswerKey}
            onChange={(e) => setShowAnswerKey(e.target.checked)}
          />
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {isLoading || !question ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading question preview...</div>
      ) : (
        <div className="space-y-4">
          <UnifiedQuestionRenderer
            question={question}
            questionNumber={1}
            totalQuestions={1}
            value={simResponses[qKey] || {}}
            onChange={(id, nextVal) => setSimResponses((prev) => ({ ...prev, [id]: nextVal }))}
            onClear={(id) => setSimResponses((prev) => ({ ...prev, [id]: {} }))}
            showCorrectKey={Boolean(showAnswerKey && data?.includeAnswerKey)}
            answerKey={data?.includeAnswerKey ? question.answerKey : null}
            explanation={data?.includeAnswerKey ? question.explanation || '' : ''}
          />

          {!showAnswerKey && (
            <div className="flex items-center gap-2 text-xs text-slate-400 px-1">
              <Lock className="w-3.5 h-3.5" />
              Student simulation mode — answer key hidden.
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
