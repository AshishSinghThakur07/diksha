// client/src/pages/HomePage.jsx

import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Button from '../components/common/Button';
import { AppearanceControl } from '../components/ui/AppearanceControl';

const HomePage = () => {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-white">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <h1 className="text-xl font-bold text-primary-700">DIKSHA</h1>
        <div className="flex items-center gap-3">
          {user ? (
            <>
              <Link to="/account/profile" className="text-sm text-gray-600 hover:text-primary-600">
                {user.fullName}
              </Link>
              <Button variant="secondary" size="sm" onClick={logout}>
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link to="/auth/login">
                <Button variant="ghost" size="sm">Sign in</Button>
              </Link>
              <Link to="/auth/signup">
                <Button size="sm">Get started</Button>
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="flex flex-col items-center justify-center min-h-[calc(100vh-64px)] px-4 text-center">
        <div className="max-w-3xl">
          <h2 className="text-4xl font-extrabold text-gray-900 sm:text-5xl">
            Smart Coaching Management
            <span className="text-primary-600"> for India</span>
          </h2>
          <p className="mt-6 text-lg text-gray-600 max-w-xl mx-auto">
            DIKSHA helps coaching institutes manage students, batches, attendance, fees, and more — all in one platform.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-4 justify-center">
            {user ? (
              <Link to="/account/profile">
                <Button size="lg">Go to Dashboard</Button>
              </Link>
            ) : (
              <>
                <Link to="/auth/signup">
                  <Button size="lg">Start free trial</Button>
                </Link>
                <Link to="/auth/login">
                  <Button variant="secondary" size="lg">Sign in</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </main>
      <footer className="mx-auto flex max-w-7xl justify-end p-4"><AppearanceControl /></footer>
    </div>
  );
};

export default HomePage;
