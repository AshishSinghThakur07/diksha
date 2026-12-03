const nodemailer = require('nodemailer');
const { integer } = require('../config/runtime');

let transport;

function configured() {
  return ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'].every((key) => process.env[key]);
}

async function deliver({ email, origin, token }) {
  if (!transport) {
    const port = integer(process.env, 'SMTP_PORT', 587, 1, 65535);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465, requireTLS: true,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
    });
  }
  const link = new URL('/auth/reset-password', origin);
  link.searchParams.set('token', token);
  await transport.sendMail({
    to: email, from: process.env.MAIL_FROM, subject: 'Reset your DIKSHA password',
    text: `Use this link to reset your password:\n${link.href}\n\nIf you did not request this, you can ignore this email.`,
  });
}

module.exports = { configured, deliver };
