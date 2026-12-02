// client/src/pages/SignupPage.jsx

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Input from '../components/common/Input';
import PasswordInput from '../components/common/PasswordInput';
import Button from '../components/common/Button';
import Alert from '../components/common/Alert';
import Card from '../components/common/Card';
import { AuthBrand } from '../components/ui/AuthBrand';

const SignupPage = () => {
  const navigate = useNavigate();
  const { signup } = useAuth();

  const [form, setForm] = useState({
    instituteName: '',
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    phone: '',
  });
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState(null);
  const [isLoading, setIsLoading] = useState(false);

  const validate = () => {
    const errs = {};
    if (!form.instituteName.trim()) errs.instituteName = 'Institute name is required.';
    if (!form.fullName.trim()) errs.fullName = 'Full name is required.';
    if (!form.email.trim()) errs.email = 'Email is required.';
    else if (!/^\S+@\S+\.\S+$/.test(form.email)) errs.email = 'Enter a valid email address.';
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
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }

    setIsLoading(true);
    try {
      await signup({
        instituteName: form.instituteName.trim(),
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        password: form.password,
        phone: form.phone.trim(),
      });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      // The server reports field-level problems keyed by the request field names.
      if (error.response?.data?.errors) setErrors(error.response.data.errors);
      setAlert({ variant: 'error', message: error.message || 'Signup failed. Please try again.' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-8">
      <div className="w-full max-w-md">
        <AuthBrand description="Register your coaching institute" />

        <Card>
          <Card.Header>
            <h2 className="text-xl font-semibold text-gray-900">Get started for free</h2>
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
              <Input
                label="Institute name"
                name="instituteName"
                type="text"
                autoComplete="organization"
                placeholder="Bright Future Academy"
                value={form.instituteName}
                onChange={handleChange}
                error={errors.instituteName}
                required
              />
              <Input
                label="Full name"
                name="fullName"
                type="text"
                autoComplete="name"
                placeholder="Rahul Sharma"
                value={form.fullName}
                onChange={handleChange}
                error={errors.fullName}
                required
              />
              <Input
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={form.email}
                onChange={handleChange}
                error={errors.email}
                required
              />
              <Input
                label="Phone number"
                name="phone"
                type="tel"
                autoComplete="tel"
                placeholder="9876543210"
                value={form.phone}
                onChange={handleChange}
                error={errors.phone}
              />
              <div>
                <label htmlFor="auth-password" className="mb-1 block text-sm font-medium text-ink">
                  Password <span className="text-red-500">*</span>
                </label>
                <PasswordInput
                  id="auth-password"
                  name="password"
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  value={form.password}
                  onChange={handleChange}
                  error={errors.password}
                />
              </div>
              <div>
                <label htmlFor="auth-confirm-password" className="mb-1 block text-sm font-medium text-ink">
                  Confirm password <span className="text-red-500">*</span>
                </label>
                <PasswordInput
                  id="auth-confirm-password"
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Repeat your password"
                  value={form.confirmPassword}
                  onChange={handleChange}
                  error={errors.confirmPassword}
                />
              </div>

              <Button type="submit" isLoading={isLoading} className="w-full mt-2">
                Create account
              </Button>
            </form>
          </Card.Body>
          <Card.Footer>
            <p className="text-center text-sm text-gray-500">
              Already have an account?{' '}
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

export default SignupPage;
