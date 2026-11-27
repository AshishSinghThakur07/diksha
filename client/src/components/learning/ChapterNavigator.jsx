// client/src/components/learning/ChapterNavigator.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Layers } from 'lucide-react';

export const LearningBreadcrumbs = ({ subject = null, chapterLabel = '', materialTitle = '' }) => (
  <nav aria-label="Learning breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
    <Link to="/dashboard/learn" className="font-medium text-primary-700 hover:underline">
      Learning Hub
    </Link>
    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
    <Link to="/dashboard/learn/subjects" className="font-medium text-primary-700 hover:underline">
      Subjects
    </Link>
    {subject && (
      <>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <Link to={`/dashboard/learn/subjects/${subject._id || subject.subjectId}`} className="font-medium text-primary-700 hover:underline">
          {subject.name}
        </Link>
      </>
    )}
    {chapterLabel && (
      <>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="font-medium text-slate-700">{chapterLabel}</span>
      </>
    )}
    {materialTitle && (
      <>
        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        <span className="truncate max-w-[240px] font-semibold text-slate-900">{materialTitle}</span>
      </>
    )}
  </nav>
);

export const ChapterNavigator = ({ chapters = [], selectedChapter = '', onSelectChapter }) => {
  if (!chapters.length) return null;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <Layers className="h-3.5 w-3.5 text-primary-600" />
        Chapters
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onSelectChapter('')}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
            !selectedChapter
              ? 'border-primary-600 bg-primary-600 text-white'
              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          All Chapters
        </button>
        {chapters.map((ch) => {
          const title = ch.chapterTitle || `Chapter ${ch.chapterNumber}`;
          const active = selectedChapter === title;
          return (
            <button
              key={`${ch.chapterNumber || 'x'}-${title}`}
              type="button"
              onClick={() => onSelectChapter(active ? '' : title)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-primary-600 bg-primary-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {ch.chapterNumber ? `Ch. ${ch.chapterNumber}: ` : ''}
              {title}
              <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
                {ch.count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default ChapterNavigator;
