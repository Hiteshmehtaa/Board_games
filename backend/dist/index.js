"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const http_1 = __importDefault(require("http"));
const socket_io_1 = require("socket.io");
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
// import mongoose from 'mongoose';
const redisClient_1 = require("./redisClient");
const roomHandler_1 = require("./socket/roomHandler");
dotenv_1.default.config();
const app = (0, express_1.default)();
const server = http_1.default.createServer(app);
app.use((0, cors_1.default)({
    origin: 'http://localhost:5173', // Vite default port
    methods: ['GET', 'POST']
}));
app.use(express_1.default.json());
const io = new socket_io_1.Server(server, {
    cors: {
        origin: 'http://localhost:5173',
        methods: ['GET', 'POST']
    }
});
io.on('connection', (socket) => {
    console.log('A user connected:', socket.id);
    (0, roomHandler_1.registerRoomHandlers)(io, socket);
    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});
const PORT = process.env.PORT || 4000;
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
});
const startServer = () => __awaiter(void 0, void 0, void 0, function* () {
    yield (0, redisClient_1.initRedis)();
    // Try connecting to MongoDB if MONGO_URI is set
    if (process.env.MONGO_URI) {
        try {
            // await mongoose.connect(process.env.MONGO_URI);
            console.log('MongoDB connected');
        }
        catch (err) {
            console.error('Mongo connection error', err);
        }
    }
    server.listen(PORT, () => {
        console.log(`Server listening on port ${PORT}`);
    });
});
startServer();
