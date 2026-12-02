// client/src/components/data-display/StatCards.jsx
import React from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { Card } from '../ui/Containers';

const renderIcon = (Icon) => {
  if (React.isValidElement(Icon) || typeof Icon === 'string' || typeof Icon === 'number') return Icon;
  if (typeof Icon === 'function' || typeof Icon?.render === 'function') return <Icon size={21} />;
  return null;
};

export const StatCard = ({
  title,
  label,
  value,
  subtitle,
  icon,
  trend, // { value: '+12%', isPositive: true }
  className = '',
  ...props
}) => (
  <Card hover className={twMerge('p-5 flex items-start justify-between gap-4', className)} {...props}>
    <div className="min-w-0">
      <p className="mb-1 text-sm font-medium text-muted">{title || label}</p>
      <div className="flex items-baseline gap-2">
        <p className="break-all text-2xl font-semibold tabular-nums tracking-tight text-ink sm:text-3xl">{value}</p>
        {trend && (
          <span className={clsx(
            'inline-flex items-center text-xs font-semibold px-1.5 py-0.5 rounded',
            trend.isPositive ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          )}>
            {trend.value}
          </span>
        )}
      </div>
      {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
    </div>
    {icon && (
      <div aria-hidden="true" className="shrink-0 rounded-xl border border-line bg-canvas p-2.5 text-xl text-ink">
        {renderIcon(icon)}
      </div>
    )}
  </Card>
);

export const ProgressBar = ({
  value = 0,
  max = 100,
  label,
  showValue = false,
  color = 'primary',
  className = '',
  ...props
}) => {
  const percentage = Math.min(100, Math.max(0, Math.round((value / max) * 100)));
  const colors = {
    primary: 'bg-primary-600',
    success: 'bg-green-500',
    warning: 'bg-amber-500',
    danger:  'bg-red-500',
  };

  return (
    <div className={twMerge('w-full', className)} {...props}>
      {(label || showValue) && (
        <div className="flex justify-between items-center text-xs text-slate-600 font-medium mb-1.5">
          {label && <span>{label}</span>}
          {showValue && <span>{percentage}%</span>}
        </div>
      )}
      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
        <div
          className={clsx('h-full rounded-full transition-all duration-300', colors[color])}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
};

export const ProgressCircle = ({
  value = 0,
  max = 100,
  size = 60,
  strokeWidth = 6,
  label,
  className = '',
  ...props
}) => {
  const percentage = Math.min(100, Math.max(0, Math.round((value / max) * 100)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <div className={twMerge('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }} {...props}>
      <svg className="w-full h-full -rotate-90" viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          className="text-slate-100 stroke-current"
          fill="transparent"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          className="text-primary-600 stroke-current transition-all duration-500"
          fill="transparent"
        />
      </svg>
      <span className="absolute text-xs font-semibold text-slate-800">
        {label || `${percentage}%`}
      </span>
    </div>
  );
};
