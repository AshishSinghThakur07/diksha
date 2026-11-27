// client/src/components/community/ReactionBar.jsx
import React, { useEffect, useState } from 'react';
import ReactionButton from './ReactionButton';
import { describeError, removeReaction, upsertReaction } from '../../services/communityService';

const REACTION_KEYS = ['like', 'helpful', 'celebrate'];

export const ReactionBar = ({
  communityId,
  targetType,
  targetId,
  reactionCounts = { like: 0, helpful: 0, celebrate: 0 },
  myReaction = null,
  canReact = false,
  onSynced,
}) => {
  const [optimistic, setOptimistic] = useState(null);
  const [pending, setPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setOptimistic(null);
  }, [targetId, myReaction, reactionCounts?.like, reactionCounts?.helpful, reactionCounts?.celebrate]);

  const effectiveMyReaction = optimistic ? optimistic.myReaction : myReaction;
  const effectiveCounts = optimistic ? optimistic.reactionCounts : reactionCounts;

  const handleToggle = async (clickedType) => {
    if (!canReact || pending) return;
    setErrorMsg('');

    const isRemoving = effectiveMyReaction === clickedType;
    const prevCounts = {
      like: Number(effectiveCounts?.like || 0),
      helpful: Number(effectiveCounts?.helpful || 0),
      celebrate: Number(effectiveCounts?.celebrate || 0),
    };
    const nextCounts = { ...prevCounts };
    if (effectiveMyReaction && nextCounts[effectiveMyReaction] > 0) {
      nextCounts[effectiveMyReaction] -= 1;
    }
    if (!isRemoving) {
      nextCounts[clickedType] = (nextCounts[clickedType] || 0) + 1;
    }

    // Apply reversible optimistic UI immediately
    setOptimistic({
      myReaction: isRemoving ? null : clickedType,
      reactionCounts: nextCounts,
    });
    setPending(true);

    try {
      const result = isRemoving
        ? await removeReaction(communityId, { targetType, targetId })
        : await upsertReaction(communityId, { targetType, targetId, reactionType: clickedType });
      setOptimistic(null);
      onSynced?.(result);
    } catch (err) {
      // Roll back to authoritative server counts immediately on failure
      setOptimistic(null);
      setErrorMsg(describeError(err).message);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        {REACTION_KEYS.map((key) => (
          <ReactionButton
            key={key}
            type={key}
            count={Number(effectiveCounts?.[key] || 0)}
            active={effectiveMyReaction === key}
            disabled={!canReact || pending}
            onClick={handleToggle}
          />
        ))}
      </div>
      {errorMsg && (
        <span className="text-xs font-medium text-rose-600" role="alert">
          Reaction failed: {errorMsg}
        </span>
      )}
    </div>
  );
};

export default ReactionBar;
