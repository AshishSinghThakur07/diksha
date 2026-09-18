// client/src/pages/DashboardPage.jsx
// Placeholder dashboard for authenticated users

import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Button from '../components/common/Button';
import Card from '../components/common/Card';

const DashboardPage = () => {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <h1 className="text-xl font-bold text-primary-700">DIKSHA</h1>
        <div className="flex items-center gap-3">
          <Link to="/account/profile" className="text-sm text-gray-600 hover:text-primary-600">
            {user?.fullName}
          </Link>
          <Button variant="secondary" size="sm" onClick={logout}>
            Sign out
          </Button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-10">
        <h2 className="text-2xl font-bold text-gray-900">
          Welcome back, {user?.fullName?.split(' ')[0]}! 👋
        </h2>
        <p className="text-gray-500 mt-1 text-sm">
          DIKSHA Dashboard — More features coming soon.
        </p>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { title: 'Students', count: '—', icon: '🎓' },
            { title: 'Batches', count: '—', icon: '📚' },
            { title: 'Attendance', count: '—', icon: '✅' },
            { title: 'Fees', count: '—', icon: '💰' },
            { title: 'Tests', count: '—', icon: '📝' },
            { title: 'Announcements', count: '—', icon: '📢' },
          ].map((item) => (
            <Card key={item.title}>
              <Card.Body className="flex items-center gap-4">
                <span className="text-3xl">{item.icon}</span>
                <div>
                  <p className="text-sm text-gray-500">{item.title}</p>
                  <p className="text-xl font-bold text-gray-900">{item.count}</p>
                </div>
              </Card.Body>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
};

export default DashboardPage;
