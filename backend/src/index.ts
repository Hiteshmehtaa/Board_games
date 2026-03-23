import dotenv from 'dotenv'; // Restarting to load new board config
dotenv.config();

import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import mongoose from 'mongoose';

import { initRedis } from './redisClient';
import { registerRoomHandlers } from './socket/roomHandler';

const app = express();
const server = http.createServer(app);

app.use(cors({
  origin: 'http://localhost:5173', // Vite default port
  methods: ['GET', 'POST']
}));
app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: 'http://localhost:5173',
    methods: ['GET', 'POST']
  }
});

io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);

  registerRoomHandlers(io, socket);

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 4000;

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

const startServer = async () => {
  await initRedis();
  
  // Try connecting to MongoDB if MONGO_URI is set
  if (process.env.MONGO_URI) {
    try {
      await mongoose.connect(process.env.MONGO_URI as string);
      console.log('MongoDB connected');
    } catch (err) {
      console.error('Mongo connection error', err);
    }
  }

  server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
  });
};

startServer();
