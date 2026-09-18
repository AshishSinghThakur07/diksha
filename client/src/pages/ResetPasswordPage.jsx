// client/src/pages/ResetPasswordPage.jsx

import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { resetPassword } from '../services/authService';
import PasswordInput from '../components/common/PasswordInput';
import Button from '../components/common/Button';
import Alert from '../components/common/Alert';
import Card from '../components/common/Card';

const ResetPasswordPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [form, setForm] = useState({ password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const validate = () => {
    const errs = {};
    if (!form.password) errs.password = 'Password is required.';
    else if (form.password.length < 8) errs.password = 'Password must be at least 8 characters.';
    if (form.password !== form.confirmPassword) errs.confirmPassword = 'Passwords do not match.';
    return errs;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setAlert(null);
    if (!token) {
      setAlert({ variant: 'error', message: 'Invalid reset link. Please request a new one.' });
      return;
    }
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setIsLoading(true);
    try {
      await resetPassword({ token, password: form.password });
      setAlert({ variant: 'success', message: 'Password reset successful! Redirecting to login...' });
      setTimeout(() => navigate('/auth/login'), 2000);
    } catch (error) {
      setAlert({ variant: 'error', message: error.message || 'Reset failed. Please try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-white flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-primary-700">DIKSHA</h1>
          <p className="mt-1 text-gray-500 text-sm">Set a new password</p>
        </div>

        <Card>
          <Card.Header>
            <h2 className="text-xl font-semibold text-gray-900">Reset password</h2>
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

            <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">
                  New password <span className="text-red-500">*</span>
                </label>
                <PasswordInput
                  name="password"
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  value={form.password}
                  onChange={handleChange}
                  error={errors.password}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">
                  Confirm new password <span className="text-red-500">*</span>
                </label>
                <PasswordInput
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Repeat your new password"
                  value={form.confirmPassword}
                  onChange={handleChange}
                  error={errors.confirmPassword}
                />
              </div>
              <Button type="submit" isLoading={isLoading} className="w-full mt-2">
                Reset password
              </Button>
            </form>
          </Card.Body>
          <Card.Footer>
            <p className="text-center text-sm text-gray-500">
              <Link to="/auth/login" className="text-primary-600 font-medium hover:underline">
                Back to login
              </Link>
            </p>
          </Card.Footer>
        </Card>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
