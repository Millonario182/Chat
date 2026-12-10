const env = require('./config/env');
const path = require('path');
const http = require('http');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { Server } = require('socket.io');

const connectDB = require('./config/db');
const { originAllowed } = require('./utils/origin');
const errorHandler = require('./middleware/errorHandler');
const setupSockets = require('./sockets');

const app = express();
const server = http.createServer(app);

app.set('trust proxy', 1); // Render, Railway, etc. terminan HTTPS en un proxy
app.disable('x-powered-by');

// HTTPS obligatorio en producción
if (env.isProd) {
  app.use((req, res, next) => {
    if (req.secure || req.path === '/api/health') return next();
    res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
  });
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'", 'wss:', 'ws:'],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // el frontend externo carga socket.io.js
}));

app.use(cors((req, cb) => cb(null, {
  origin: originAllowed(req.header('Origin'), req.headers.host),
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
})));

app.use('/api', (req, res, next) => {
  if (!originAllowed(req.header('Origin'), req.headers.host)) return res.status(403).json({ error: 'Origen no permitido' });
  next();
});
app.use('/api', rateLimit({ windowMs: 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use(express.json({ limit: '400kb' }));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: mongoose.connection.readyState === 1 ? 'up' : 'down', time: new Date().toISOString() });
});
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/conversations', require('./routes/conversationRoutes'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

if (env.serveFrontend) {
  const dir = path.join(__dirname, '../frontend');
  app.use(express.static(dir, { extensions: ['html'], maxAge: env.isProd ? '1h' : 0 }));
  app.get('/', (req, res) => res.sendFile(path.join(dir, 'index.html')));
}

app.use(errorHandler);

const io = new Server(server, {
  cors: { origin: (origin, cb) => cb(null, !origin || env.clientOrigins.includes(origin) || (!env.isProd && /localhost|127\.0\.0\.1/.test(origin))) },
  allowRequest: (req, cb) => cb(null, originAllowed(req.headers.origin, req.headers.host)),
  maxHttpBufferSize: 100 * 1024,
  pingInterval: 25000,
  pingTimeout: 20000,
});
app.set('io', io);
setupSockets(io);

connectDB(env.mongoUri)
  .then(() => server.listen(env.port, () => console.log(`[server] Escuchando en el puerto ${env.port} (${env.isProd ? 'producción' : 'desarrollo'})`)))
  .catch((err) => {
    console.error('[server] No se pudo conectar a MongoDB:', err.message);
    process.exit(1);
  });

const shutdown = () => {
  console.log('[server] Cerrando…');
  io.close();
  server.close(() => mongoose.connection.close().then(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
