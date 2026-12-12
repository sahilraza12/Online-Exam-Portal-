import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import mongoose from 'mongoose';
import cors from 'cors';
import dotenv from 'dotenv';
import authRoutes from './routes/authRoutes.js';
import examRoutes from './routes/examRoutes.js';

dotenv.config();

const app = express();
const server = http.createServer(app);

// Normalize allowed origins (removes trailing slashes & supports local + Vercel URLs)
const allowedOrigins = [
  process.env.CLIENT_URL,
  'http://localhost:5173',
]
  .filter(Boolean)
  .map((url) => url.replace(/\/$/, ''));

const corsOriginHandler = (origin, callback) => {
  // Allow requests with no origin (mobile apps, curl, Render health checks)
  if (!origin) return callback(null, true);
  const cleanOrigin = origin.replace(/\/$/, '');
  if (allowedOrigins.includes(cleanOrigin) || cleanOrigin.endsWith('.vercel.app')) {
    return callback(null, true);
  }
  return callback(new Error(`CORS blocked for origin: ${origin}`));
};

const io = new Server(server, {
  cors: {
    origin: corsOriginHandler,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
  },
  pingTimeout: 60000,
  pingInterval: 25000,
});

app.use(
  cors({
    origin: corsOriginHandler,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ limit: '5mb', extended: true }));

app.get('/', (req, res) => {
  res.send('Online Exam Portal API is Running');
});

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    dbState: mongoose.connection.readyState === 1 ? 'CONNECTED' : 'DISCONNECTED',
    timestamp: new Date(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/exams', examRoutes);

const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB Connected Successfully');
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('MongoDB Connection Error; server was not started:', err);
    process.exitCode = 1;
  });

io.on('connection', (socket) => {
  socket.on('join_exam', ({ studentId, name, examId }) => {
    if (!examId) return;
    socket.join(examId);
    io.to(examId).emit('student_status_update', {
      studentId,
      name,
      status: 'ACTIVE',
      warnings: 0,
    });
  });

  socket.on('cheating_alert', ({ studentId, name, examId, warningCount, reason }) => {
    if (!examId) return;
    io.to(examId).emit('admin_cheating_alert', {
      studentId,
      name,
      warningCount,
      reason,
      timestamp: new Date(),
    });
  });

  socket.on('force_submit_student', ({ studentId, examId }) => {
    if (!examId || !studentId) return;
    io.to(examId).emit(`terminate_${studentId}`);
  });
});
