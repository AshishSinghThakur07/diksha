// client/src/components/parents/ParentForm.jsx
import React, { useState } from 'react';
import { Button } from '../ui';
import { Input, Select } from '../forms';
import { Alert } from '../feedback';

export const ParentForm = ({ initialData = {}, onSubmit, onCancel, isSubmitting = false, fieldErrors = {} }) => {
  const [formData, setFormData] = useState({
    firstName: initialData.firstName || '',
    middleName: initialData.middleName || '',
    lastName: initialData.lastName || '',
    phone: initialData.phone || '',
    alternatePhone: initialData.alternatePhone || '',
    email: initialData.email || '',
    preferredLanguage: initialData.preferredLanguage || 'en',
  });
  const [error, setError] = useState(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.firstName.trim()) {
      setError('First name is required');
      return;
    }
    if (!formData.phone.trim() && !formData.email.trim()) {
      setError('At least one of phone or email is required');
      return;
    }
    setError(null);
    onSubmit({
      firstName: formData.firstName.trim(),
      middleName: formData.middleName.trim(),
      lastName: formData.lastName.trim(),
      phone: formData.phone.trim(),
      alternatePhone: formData.alternatePhone.trim(),
      email: formData.email.trim(),
      preferredLanguage: formData.preferredLanguage,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
      {error && <Alert variant="error">{error}</Alert>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Input
          label="First Name"
          name="firstName"
          value={formData.firstName}
          onChange={handleChange}
          error={fieldErrors.firstName}
          required
        />
        <Input
          label="Middle Name"
          name="middleName"
          value={formData.middleName}
          onChange={handleChange}
          error={fieldErrors.middleName}
        />
        <Input
          label="Last Name"
          name="lastName"
          value={formData.lastName}
          onChange={handleChange}
          error={fieldErrors.lastName}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Input
          label="Phone Number"
          name="phone"
          value={formData.phone}
          onChange={handleChange}
          error={fieldErrors.phone}
          placeholder="10-digit mobile number"
        />
        <Input
          label="Alternate Phone"
          name="alternatePhone"
          value={formData.alternatePhone}
          onChange={handleChange}
          error={fieldErrors.alternatePhone}
          placeholder="Alternate number (optional)"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Input
          label="Email Address"
          type="email"
          name="email"
          value={formData.email}
          onChange={handleChange}
          error={fieldErrors.email}
          placeholder="guardian@example.com"
        />
        <Select
          label="Preferred Language"
          name="preferredLanguage"
          value={formData.preferredLanguage}
          onChange={handleChange}
          error={fieldErrors.preferredLanguage}
          options={[
            { value: 'en', label: 'English' },
            { value: 'hi', label: 'Hindi' },
          ]}
        />
      </div>

      <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Saving...' : 'Save Parent'}
        </Button>
      </div>
    </form>
  );
};

export default ParentForm;
