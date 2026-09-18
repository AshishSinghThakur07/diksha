// client/src/pages/ForgotPasswordPage.jsx

import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../services/authService';
import Input from '../components/common/Input';
import Button from '../components/common/Button';
import Alert from '../components/common/Alert';
import Card from '../components/common/Card';

const ForgotPasswordPage = () => {
  const [email, setEmail] = useState('');
  const [alert, setAlert] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAlert(null);
    if (!email.trim()) {
      setAlert({ variant: 'error', message: 'Email address is required.' });
      return;
    }

    setIsLoading(true);
    try {
      const data = await forgotPassword({ email: email.trim() });
      setAlert({ variant: 'success', message: data.message });
      setSubmitted(true);
    } catch (error) {
      setAlert({ variant: 'error', message: error.message || 'Something went wrong. Please try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-white flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-primary-700">DIKSHA</h1>
          <p className="mt-1 text-gray-500 text-sm">Reset your password</p>
        </div>

        <Card>
          <Card.Header>
            <h2 className="text-xl font-semibold text-gray-900">Forgot password?</h2>
            <p className="mt-1 text-sm text-gray-500">
              Enter your email and we&apos;ll send you a reset link.
            </p>
          </Card.Header>
          <Card.Body>
            {alert && (
              <Alert
                variant={alert.variant}
                message={alert.message}
                onClose={() => setAlert(null)}
                className="mb-4"
              />
            )}

            {!submitted ? (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
                <Input
                  label="Email address"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <Button type="submit" isLoading={isLoading} className="w-full">
                  Send reset link
                </Button>
              </form>
            ) : (
              <p className="text-sm text-gray-600 text-center">
                Check your inbox for the reset link. It may take a minute.
              </p>
            )}
          </Card.Body>
          <Card.Footer>
            <p className="text-center text-sm text-gray-500">
              Remember your password?{' '}
              <Link to="/auth/login" className="text-primary-600 font-medium hover:underline">
                Sign in
              </Link>
            </p>
          </Card.Footer>
        </Card>
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
