import { Server, Socket } from 'socket.io';
import redisClient from '../redisClient';
import { GameEngine } from '../game/GameEngine';

export const registerRoomHandlers = (io: Server, socket: Socket) => {
  
  socket.on('create_room', async (payload: { username: string }, callback) => {
    try {
      const roomCode = Math.random().toString(36).substring(2, 8).toUpperCase();
      
      const gameState = {
        roomId: roomCode,
        host: socket.id,
        players: [{ id: socket.id, username: payload.username, ready: false }],
        status: 'waiting', // waiting, playing, finished
      };
      
      await redisClient.set(`room:${roomCode}`, JSON.stringify(gameState), {
        EX: 3600 // Expire in 1 hour if inactive
      });
      
      socket.join(roomCode);
      if (callback) callback({ success: true, roomCode, gameState });
    } catch (err) {
      console.error(err);
      if (callback) callback({ success: false, error: 'Failed to create room' });
    }
  });

  socket.on('join_room', async (payload: { roomCode: string, username: string }, callback) => {
    try {
      const roomStr = await redisClient.get(`room:${payload.roomCode}`);
      if (!roomStr) {
        if (callback) return callback({ success: false, error: 'Room not found' });
        return;
      }

      const gameState = JSON.parse(roomStr);
      if (gameState.status !== 'waiting') {
        if (callback) return callback({ success: false, error: 'Game already started' });
        return;
      }

      if (gameState.players.length >= 6) {
        if (callback) return callback({ success: false, error: 'Room is full' });
        return;
      }

      gameState.players.push({ id: socket.id, username: payload.username, ready: false });
      
      await redisClient.set(`room:${payload.roomCode}`, JSON.stringify(gameState), { EX: 3600 });
      
      socket.join(payload.roomCode);
      
      // Notify others in room
      socket.to(payload.roomCode).emit('player_joined', { players: gameState.players });
      
      if (callback) callback({ success: true, gameState });
    } catch (err) {
      console.error(err);
      if (callback) callback({ success: false, error: 'Failed to join room' });
    }
  });

  socket.on('start_game', async (payload: { roomCode: string }, callback) => {
    try {
      const state = await GameEngine.startMatch(payload.roomCode);
      if (!state) {
        if (callback) return callback({ success: false, error: 'Failed to start match' });
        return;
      }
      
      io.to(payload.roomCode).emit('game_started', state);
      if (callback) callback({ success: true });
    } catch (err: any) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('roll_dice', async (payload: { roomCode: string }, callback) => {
    try {
      const result = await GameEngine.rollDice(payload.roomCode, socket.id);
      if (!result) {
        if (callback) return callback({ success: false, error: 'Failed to roll dice' });
        return;
      }

      io.to(payload.roomCode).emit('state_update', result.state);
      io.to(payload.roomCode).emit('dice_rolled', { playerId: socket.id, roll: result.roll });
      if (callback) callback({ success: true });
    } catch (err: any) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('buy_property', async (payload: { roomCode: string }, callback) => {
    try {
      const state = await GameEngine.buyProperty(payload.roomCode, socket.id);
      if (!state) {
        if (callback) return callback({ success: false, error: 'Failed to buy property' });
        return;
      }

      io.to(payload.roomCode).emit('state_update', state);
      if (callback) callback({ success: true });
    } catch (err: any) {
      if (callback) callback({ success: false, error: err.message });
    }
  });

  socket.on('end_turn', async (payload: { roomCode: string }, callback) => {
    try {
      const state = await GameEngine.endTurn(payload.roomCode);
      if (!state) {
        if (callback) return callback({ success: false, error: 'Failed to end turn' });
        return;
      }

      io.to(payload.roomCode).emit('state_update', state);
      if (callback) callback({ success: true });
    } catch (err: any) {
      if (callback) callback({ success: false, error: err.message });
    }
  });
};
