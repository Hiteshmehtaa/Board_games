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
exports.registerRoomHandlers = void 0;
const redisClient_1 = __importDefault(require("../redisClient"));
const GameEngine_1 = require("../game/GameEngine");
const registerRoomHandlers = (io, socket) => {
    socket.on('create_room', (payload, callback) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
            const gameState = {
                roomId: roomCode,
                host: socket.id,
                players: [{ id: socket.id, username: payload.username, ready: false }],
                status: 'waiting', // waiting, playing, finished
            };
            yield redisClient_1.default.set(`room:${roomCode}`, JSON.stringify(gameState), {
                EX: 3600 // Expire in 1 hour if inactive
            });
            socket.join(roomCode);
            callback({ success: true, roomCode, gameState });
        }
        catch (err) {
            console.error(err);
            callback({ success: false, error: 'Failed to create room' });
        }
    }));
    socket.on('join_room', (payload, callback) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const roomStr = yield redisClient_1.default.get(`room:${payload.roomCode}`);
            if (!roomStr) {
                return callback({ success: false, error: 'Room not found' });
            }
            const gameState = JSON.parse(roomStr);
            if (gameState.status !== 'waiting') {
                return callback({ success: false, error: 'Game already started' });
            }
            if (gameState.players.length >= 6) {
                return callback({ success: false, error: 'Room is full' });
            }
            gameState.players.push({ id: socket.id, username: payload.username, ready: false });
            yield redisClient_1.default.set(`room:${payload.roomCode}`, JSON.stringify(gameState), { EX: 3600 });
            socket.join(payload.roomCode);
            // Notify others in room
            socket.to(payload.roomCode).emit('player_joined', { players: gameState.players });
            callback({ success: true, gameState });
        }
        catch (err) {
            console.error(err);
            callback({ success: false, error: 'Failed to join room' });
        }
    }));
    socket.on('start_game', (payload, callback) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const state = yield GameEngine_1.GameEngine.startMatch(payload.roomCode);
            if (!state)
                return callback({ success: false, error: 'Failed to start match' });
            io.to(payload.roomCode).emit('game_started', state);
            callback({ success: true });
        }
        catch (err) {
            callback({ success: false, error: err.message });
        }
    }));
    socket.on('roll_dice', (payload, callback) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const result = yield GameEngine_1.GameEngine.rollDice(payload.roomCode, socket.id);
            if (!result)
                return callback({ success: false, error: 'Failed to roll dice' });
            io.to(payload.roomCode).emit('state_update', result.state);
            io.to(payload.roomCode).emit('dice_rolled', { playerId: socket.id, roll: result.roll });
            callback({ success: true });
        }
        catch (err) {
            callback({ success: false, error: err.message });
        }
    }));
    socket.on('buy_property', (payload, callback) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const state = yield GameEngine_1.GameEngine.buyProperty(payload.roomCode, socket.id);
            if (!state)
                return callback({ success: false, error: 'Failed to buy property' });
            io.to(payload.roomCode).emit('state_update', state);
            callback({ success: true });
        }
        catch (err) {
            callback({ success: false, error: err.message });
        }
    }));
    socket.on('end_turn', (payload, callback) => __awaiter(void 0, void 0, void 0, function* () {
        try {
            const state = yield GameEngine_1.GameEngine.endTurn(payload.roomCode);
            if (!state)
                return callback({ success: false, error: 'Failed to end turn' });
            io.to(payload.roomCode).emit('state_update', state);
            callback({ success: true });
        }
        catch (err) {
            callback({ success: false, error: err.message });
        }
    }));
};
exports.registerRoomHandlers = registerRoomHandlers;
