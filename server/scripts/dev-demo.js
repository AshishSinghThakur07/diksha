require('dotenv').config();

const main = async () => {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo accounts can only be seeded outside production.');
  process.env.NODE_ENV = process.env.NODE_ENV || 'development';
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'demo-only-secret-not-for-production';
  process.env.PORT = process.env.PORT || '5000';

  if (!process.env.DEMO_DATABASE_URL) throw new Error('Set DEMO_DATABASE_URL to a dedicated PostgreSQL demo database.');
  process.env.DATABASE_URL = process.env.DEMO_DATABASE_URL;
  await require('../seeds/seed').seed();

  console.log('\n[demo] Sign in with password  Diksha@123  as:');
  console.log('         owner@insta.example.com    institute admin (all branches)');
  console.log('         admin@insta.example.com    branch admin    (Main only)');
  console.log('         teacher@insta.example.com  tutor           (Main + North — try the branch switcher)');
  console.log('         student@insta.example.com  student');
  console.log('         owner@instb.example.com    a different institute (tenant isolation; on a free trial)');
  console.log('         platform@diksha.example.com  platform administrator (plans and every subscription)\n');

  require('../src/server');
};

main().catch((err) => {
  console.error('[demo] failed:', err);
  process.exit(1);
});
