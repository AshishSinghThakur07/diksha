// client/src/components/learning/BookmarkButton.jsx
import React from 'react';
import { Bookmark } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addBookmark, removeBookmark, describeError } from '../../services/studyMaterialService';
import { useToast } from '../feedback/Toast';

export const BookmarkButton = ({ materialId, isBookmarked = false, onChanged, size = 'sm' }) => {
  const queryClient = useQueryClient();
  const { addToast } = useToast();

  const mutation = useMutation({
    mutationFn: async (currentlyBookmarked) => {
      if (currentlyBookmarked) {
        return removeBookmark(materialId);
      }
      return addBookmark(materialId);
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['learning-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['learning-bookmarks'] });
      queryClient.invalidateQueries({ queryKey: ['learning-material', materialId] });
      addToast(data.bookmarked ? 'Added to bookmarks.' : 'Removed from bookmarks.', 'success');
      onChanged?.(data.bookmarked);
    },
    onError: (err) => {
      addToast(describeError(err).message, 'error');
    },
  });

  const pad = size === 'md' ? 'px-3 py-2 text-xs' : 'px-2.5 py-1.5 text-xs';

  return (
    <button
      type="button"
      disabled={mutation.isPending}
      onClick={(e) => {
        e.stopPropagation();
        mutation.mutate(isBookmarked);
      }}
      aria-pressed={isBookmarked}
      aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark material'}
      className={`inline-flex items-center gap-1.5 rounded-lg border font-medium transition-colors disabled:opacity-50 ${pad} ${
        isBookmarked
          ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
      }`}
    >
      <Bookmark className={`h-3.5 w-3.5 ${isBookmarked ? 'fill-amber-500 text-amber-600' : ''}`} />
      <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
    </button>
  );
};

export default BookmarkButton;
