// client/src/components/questions/advanced/SubQuestionField.jsx
// Shared sub-question renderer reused cleanly by PassageRenderer & MultiPartQuestionRenderer (Module 28).

import { SingleChoiceQuestion } from '../../mcq/SingleChoiceQuestion';
import { MultipleChoiceQuestion } from '../../mcq/MultipleChoiceQuestion';
import { TrueFalseQuestion } from '../../mcq/TrueFalseQuestion';
import { FillBlankRenderer } from './FillBlankRenderer';
import { NumericalRenderer } from './NumericalRenderer';
import { ShortAnswerRenderer } from './ShortAnswerRenderer';
import { LongAnswerRenderer } from './LongAnswerRenderer';

export const SubQuestionField = ({
  subQuestion,
  value = {},
  onChange,
  disabled = false,
  showCorrectKey = false,
  subKey = null,
}) => {
  const sid = String(subQuestion.subId);
  const type = subQuestion.questionType;

  if (type === 'single_choice') {
    return (
      <SingleChoiceQuestion
        questionId={sid}
        options={subQuestion.options || []}
        selectedOptionIds={value.selectedOptionIds || []}
        onChange={(ids) => onChange({ ...value, selectedOptionIds: ids })}
        disabled={disabled}
        showCorrectKey={showCorrectKey}
        correctOptionIds={subKey?.correctOptionIds || []}
      />
    );
  }
  if (type === 'multiple_choice') {
    return (
      <MultipleChoiceQuestion
        questionId={sid}
        options={subQuestion.options || []}
        selectedOptionIds={value.selectedOptionIds || []}
        onChange={(ids) => onChange({ ...value, selectedOptionIds: ids })}
        disabled={disabled}
        partialMarkingAllowed={Boolean(subQuestion.partialMarkingAllowed)}
        showCorrectKey={showCorrectKey}
        correctOptionIds={subKey?.correctOptionIds || []}
      />
    );
  }
  if (type === 'true_false') {
    return (
      <TrueFalseQuestion
        questionId={sid}
        options={subQuestion.options || []}
        selectedOptionIds={value.selectedOptionIds || []}
        onChange={(ids) => onChange({ ...value, selectedOptionIds: ids })}
        disabled={disabled}
        showCorrectKey={showCorrectKey}
        correctOptionIds={subKey?.correctOptionIds || []}
      />
    );
  }
  if (type === 'fill_blank') {
    return (
      <FillBlankRenderer
        question={{ ...subQuestion, typeConfig: { blanks: subQuestion.blanks || [] } }}
        value={value}
        onChange={onChange}
        disabled={disabled}
        showCorrectKey={showCorrectKey}
        answerKey={subKey}
      />
    );
  }
  if (type === 'numerical') {
    return (
      <NumericalRenderer
        question={subQuestion}
        value={value}
        onChange={onChange}
        disabled={disabled}
        showCorrectKey={showCorrectKey}
        answerKey={subKey ? { numericalKey: subKey.numericalKey } : null}
      />
    );
  }
  if (type === 'short_answer') {
    return (
      <ShortAnswerRenderer
        question={subQuestion}
        value={value}
        onChange={onChange}
        disabled={disabled}
        showCorrectKey={showCorrectKey}
        answerKey={subKey}
      />
    );
  }
  return (
    <LongAnswerRenderer
      question={subQuestion}
      value={value}
      onChange={onChange}
      disabled={disabled}
      showCorrectKey={showCorrectKey}
      answerKey={subKey}
    />
  );
};
