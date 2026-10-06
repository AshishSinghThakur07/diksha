// server/src/app.js
// Express application setup

const express = require('express');
const cors    = require('cors');
const cookieParser = require('cookie-parser');

const authRoutes      = require('./routes/auth.routes');
const accountRoutes   = require('./routes/account.routes');
const instituteRoutes = require('./routes/institute.routes');
const branchRoutes    = require('./routes/branch.routes');
const { notFound, errorHandler } = require('./middleware/error.middleware');

const app = express();

// ─── CORS ─────────────────────────────────────────────────────────────────────
const allowedOrigins = [
  process.env.CLIENT_URL || 'http://localhost:5173',
  'http://localhost:5173',
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS: Origin "${origin}" not allowed.`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ─── BODY PARSING ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());

// ─── HEALTH CHECK ──────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'DIKSHA API is running.',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    version: '1.0.0',
  });
});

// ─── API ROUTES ────────────────────────────────────────────────────────────────
app.use('/api/auth',       authRoutes);
app.use('/api/account',    accountRoutes);
app.use('/api/institutes', instituteRoutes);
app.use('/api/branches',   branchRoutes);

// ─── ERROR HANDLING ────────────────────────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

module.exports = app;
