require('dotenv').config();
const { connectDB, disconnectDB } = require('../src/config/database');
const Institute = require('../src/models/Institute');
const User = require('../src/models/User');
const { randomBytes } = require('node:crypto');

async function readPassword() {
  const input = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > 74) throw new Error('Use an initial password of at most 72 UTF-8 bytes.');
    input.push(chunk);
  }
  const password = Buffer.concat(input).toString('utf8').replace(/\r?\n$/, '');
  if (password.length < 16 || Buffer.byteLength(password) > 72) {
    throw new Error('Provide a unique initial password of 16 characters or more, within 72 UTF-8 bytes.');
  }
  return password;
}

async function run() {
  const email = process.env.DIKSHA_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const fullName = process.env.DIKSHA_BOOTSTRAP_NAME?.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !fullName || fullName.length < 2) {
    throw new Error('Provide a valid DIKSHA_BOOTSTRAP_EMAIL and DIKSHA_BOOTSTRAP_NAME.');
  }
  if (process.stdin.isTTY) throw new Error('Supply the initial password on standard input from the approved secret store.');
  const password = await readPassword();
  const connection = await connectDB();
  try {
    await connection.transactionForCollection('platform-bootstrap', async () => {
      if (await User.exists({ role: 'super_admin' })) throw new Error('A DIKSHA platform administrator already exists.');
      const institute = await Institute.create({ name: 'DIKSHA Platform', slug: `diksha-platform-${randomBytes(6).toString('hex')}` });
      await User.create({ instituteId: institute._id, role: 'super_admin', email, fullName, password, status: 'active' });
    });
    console.log('DIKSHA platform administrator created.');
  } finally { await disconnectDB(); }
}

run().catch((error) => {
  console.error(error.name === 'Error' && !error.code ? error.message : 'Platform administrator bootstrap failed.');
  process.exitCode = 1;
});
