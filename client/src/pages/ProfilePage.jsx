// client/src/pages/ProfilePage.jsx

import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { uploadFile } from '../services/fileService';
import Input from '../components/common/Input';
import PasswordInput from '../components/common/PasswordInput';
import Button from '../components/common/Button';
import Alert from '../components/common/Alert';
import Card from '../components/common/Card';

const ProfilePage = () => {
  const { user, logout, checkAuth } = useAuth();

  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    phone: user?.phone || '',
    preferredLanguage: user?.preferredLanguage || 'en',
  });
  const [profileAlert, setProfileAlert] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [passwordAlert, setPasswordAlert] = useState(null);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordErrors, setPasswordErrors] = useState({});
  const [avatarUploading, setAvatarUploading] = useState(false);

  const canUploadAvatar = Boolean(user?.instituteId) && user?.role !== 'super_admin';

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setProfileAlert({ variant: 'error', message: 'Profile avatar must be 2 MB or smaller (PNG, JPG, WEBP).' });
      return;
    }
    setProfileAlert(null);
    setAvatarUploading(true);
    try {
      const uploaded = await uploadFile(file, {
        category: 'profile_avatar',
        resourceTypeRef: 'User',
        resourceId: user?.id || user?._id,
      });
      const nextAvatarUrl = uploaded?.secureUrl || `/api/files/${uploaded._id}/preview?redirect=1`;
      await api.put('/account/profile', { avatarUrl: nextAvatarUrl });
      await checkAuth();
      setProfileAlert({ variant: 'success', message: 'Profile avatar updated.' });
    } catch (error) {
      setProfileAlert({ variant: 'error', message: error?.response?.data?.message || error.message });
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleProfileChange = (e) => {
    const { name, value } = e.target;
    setProfileForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setProfileAlert(null);
    setProfileLoading(true);
    try {
      await api.put('/account/profile', profileForm);
      await checkAuth();
      setProfileAlert({ variant: 'success', message: 'Profile updated successfully.' });
    } catch (error) {
      setProfileAlert({ variant: 'error', message: error.message });
    } finally {
      setProfileLoading(false);
    }
  };

  const handlePasswordChange = (e) => {
    const { name, value } = e.target;
    setPasswordForm((prev) => ({ ...prev, [name]: value }));
    if (passwordErrors[name]) setPasswordErrors((prev) => ({ ...prev, [name]: '' }));
  };

  const validatePassword = () => {
    const errs = {};
    if (!passwordForm.currentPassword) errs.currentPassword = 'Current password is required.';
    if (!passwordForm.newPassword) errs.newPassword = 'New password is required.';
    else if (passwordForm.newPassword.length < 8) errs.newPassword = 'Password must be at least 8 characters.';
    if (passwordForm.newPassword !== passwordForm.confirmNewPassword)
      errs.confirmNewPassword = 'Passwords do not match.';
    return errs;
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordAlert(null);
    const errs = validatePassword();
    if (Object.keys(errs).length > 0) { setPasswordErrors(errs); return; }

    setPasswordLoading(true);
    try {
      await api.put('/account/change-password', {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordAlert({ variant: 'success', message: 'Password changed successfully.' });
      setPasswordForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
    } catch (error) {
      setPasswordAlert({ variant: 'error', message: error.message });
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <h1 className="text-xl font-bold text-primary-700">DIKSHA</h1>
        <Button variant="ghost" size="sm" onClick={logout}>
          Sign out
        </Button>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8 flex flex-col gap-6">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">My Profile</h2>
          <p className="text-gray-500 text-sm mt-1">Manage your account information</p>
        </div>

        {/* Profile info */}
        <Card>
          <Card.Header>
            <h3 className="font-semibold text-gray-900">Personal Information</h3>
          </Card.Header>
          <Card.Body>
            {profileAlert && (
              <Alert
                variant={profileAlert.variant}
                message={profileAlert.message}
                onClose={() => setProfileAlert(null)}
                className="mb-4"
              />
            )}
            {canUploadAvatar && (
              <div className="flex items-center gap-4 mb-5 pb-5 border-b border-gray-100">
                <div className="h-14 w-14 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center font-semibold overflow-hidden shrink-0">
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt={user?.fullName || 'Avatar'} className="h-full w-full object-cover" />
                  ) : (
                    <span>{(user?.fullName || 'U').charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <div className="space-y-1">
                  <label className="inline-flex cursor-pointer items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50">
                    {avatarUploading ? 'Uploading…' : 'Change Avatar'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={avatarUploading}
                      onChange={handleAvatarChange}
                    />
                  </label>
                  <p className="text-xs text-gray-500">PNG, JPG, or WEBP up to 2 MB.</p>
                </div>
              </div>
            )}
            <form onSubmit={handleProfileSubmit} className="flex flex-col gap-4">
              <Input label="Full name" name="fullName" value={profileForm.fullName} onChange={handleProfileChange} required />
              <Input label="Email address" name="email" type="email" value={user?.email || ''} disabled />
              <Input label="Phone number" name="phone" type="tel" value={profileForm.phone} onChange={handleProfileChange} />
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-gray-700">Preferred language</label>
                <select
                  name="preferredLanguage"
                  value={profileForm.preferredLanguage}
                  onChange={handleProfileChange}
                  className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="en">English</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                </select>
              </div>
              <Button type="submit" isLoading={profileLoading}>Save changes</Button>
            </form>
          </Card.Body>
        </Card>

        {/* Change password */}
        <Card>
          <Card.Header>
            <h3 className="font-semibold text-gray-900">Change Password</h3>
          </Card.Header>
          <Card.Body>
            {passwordAlert && (
              <Alert
                variant={passwordAlert.variant}
                message={passwordAlert.message}
                onClose={() => setPasswordAlert(null)}
                className="mb-4"
              />
            )}
            <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Current password</label>
                <PasswordInput name="currentPassword" value={passwordForm.currentPassword} onChange={handlePasswordChange} error={passwordErrors.currentPassword} />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">New password</label>
                <PasswordInput name="newPassword" value={passwordForm.newPassword} onChange={handlePasswordChange} error={passwordErrors.newPassword} />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Confirm new password</label>
                <PasswordInput name="confirmNewPassword" value={passwordForm.confirmNewPassword} onChange={handlePasswordChange} error={passwordErrors.confirmNewPassword} />
              </div>
              <Button type="submit" isLoading={passwordLoading}>Update password</Button>
            </form>
          </Card.Body>
        </Card>
      </main>
    </div>
  );
};

export default ProfilePage;
