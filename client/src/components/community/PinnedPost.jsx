// client/src/components/community/PinnedPost.jsx
import React from 'react';
import { Pin } from 'lucide-react';

export const PinnedPost = ({ label = 'Pinned Discussion' }) => (
  <span className="inline-flex items-center gap-1 rounded-full border border-primary-200 bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">
    <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
    {label}
  </span>
);

export default PinnedPost;
