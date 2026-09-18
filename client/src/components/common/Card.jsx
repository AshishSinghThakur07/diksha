// client/src/components/common/Card.jsx

import React from 'react';
import { clsx } from 'clsx';

const Card = ({ children, className = '', ...props }) => {
  return (
    <div
      className={clsx(
        'rounded-xl bg-white shadow-sm border border-gray-200',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

const CardHeader = ({ children, className = '' }) => (
  <div className={clsx('px-6 py-5 border-b border-gray-100', className)}>{children}</div>
);

const CardBody = ({ children, className = '' }) => (
  <div className={clsx('px-6 py-5', className)}>{children}</div>
);

const CardFooter = ({ children, className = '' }) => (
  <div className={clsx('px-6 py-4 border-t border-gray-100 bg-gray-50 rounded-b-xl', className)}>
    {children}
  </div>
);

Card.Header = CardHeader;
Card.Body = CardBody;
Card.Footer = CardFooter;

export default Card;
