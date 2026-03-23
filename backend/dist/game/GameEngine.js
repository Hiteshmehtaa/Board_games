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
exports.GameEngine = void 0;
const redisClient_1 = __importDefault(require("../redisClient"));
const board_json_1 = __importDefault(require("../config/board.json"));
class GameEngine {
    static startMatch(roomId) {
        return __awaiter(this, void 0, void 0, function* () {
            const data = yield redisClient_1.default.get(`room:${roomId}`);
            if (!data)
                return null;
            let state = JSON.parse(data);
            if (state.players.length < 2) {
                throw new Error('Not enough players to start');
            }
            // Initialize players
            state.status = 'playing';
            state.turnIndex = 0;
            state.log = ['Game has started!'];
            state.players = state.players.map(p => (Object.assign(Object.assign({}, p), { position: 0, money: 1500, properties: [], inJail: false, jailTurns: 0 })));
            state.board = board_json_1.default;
            yield redisClient_1.default.set(`room:${roomId}`, JSON.stringify(state));
            return state;
        });
    }
    static rollDice(roomId, playerId) {
        return __awaiter(this, void 0, void 0, function* () {
            const data = yield redisClient_1.default.get(`room:${roomId}`);
            if (!data)
                return null;
            let state = JSON.parse(data);
            const activePlayer = state.players[state.turnIndex];
            if (activePlayer.id !== playerId) {
                throw new Error('Not your turn');
            }
            const d1 = Math.floor(Math.random() * 6) + 1;
            const d2 = Math.floor(Math.random() * 6) + 1;
            // basic movement (ignore doubles for now)
            activePlayer.position = (activePlayer.position + d1 + d2) % 40;
            if (activePlayer.position < (activePlayer.position - d1 - d2)) {
                // passed GO
                activePlayer.money += 200;
                state.log.push(`${activePlayer.username} passed GO and collected $200.`);
            }
            state.log.push(`${activePlayer.username} rolled ${d1} and ${d2}, landed on ${board_json_1.default[activePlayer.position].name}.`);
            const currentTile = board_json_1.default[activePlayer.position];
            // Auto-rent payment if landlord exists
            if (currentTile.type === 'property' || currentTile.type === 'railroad' || currentTile.type === 'utility') {
                const landlord = state.players.find(p => p.properties.includes(activePlayer.position));
                if (landlord && landlord.id !== activePlayer.id) {
                    const rentAmount = this.calculateRent(state, activePlayer.position, landlord);
                    activePlayer.money -= rentAmount;
                    landlord.money += rentAmount;
                    state.log.push(`${activePlayer.username} paid $${rentAmount} rent to ${landlord.username}.`);
                }
            }
            yield redisClient_1.default.set(`room:${roomId}`, JSON.stringify(state));
            return { state, roll: [d1, d2] };
        });
    }
    static endTurn(roomId) {
        return __awaiter(this, void 0, void 0, function* () {
            const data = yield redisClient_1.default.get(`room:${roomId}`);
            if (!data)
                return null;
            let state = JSON.parse(data);
            state.turnIndex = (state.turnIndex + 1) % state.players.length;
            state.log.push(`Turn ended. It is now ${state.players[state.turnIndex].username}'s turn.`);
            yield redisClient_1.default.set(`room:${roomId}`, JSON.stringify(state));
            return state;
        });
    }
    static buyProperty(roomId, playerId) {
        return __awaiter(this, void 0, void 0, function* () {
            const data = yield redisClient_1.default.get(`room:${roomId}`);
            if (!data)
                return null;
            let state = JSON.parse(data);
            // We check the PREVIOUS player's position because rollDice advances the turn index
            // Wait, that's not ideal. Let's change rollDice to NOT advance turn index immediately, 
            // or provide an 'end_turn' event. Standard Monopoly is: Roll -> Action -> End Turn.
            // For now, let's look for the player whose turn it just WAS (the person who just landed)
            // Actually, better to keep turnIndex on the current player until they hit 'End Turn'.
            const player = state.players.find(p => p.id === playerId);
            if (!player)
                return null;
            const tile = board_json_1.default[player.position];
            if (!['property', 'railroad', 'utility'].includes(tile.type)) {
                throw new Error('This tile cannot be purchased');
            }
            // Check if already owned
            const isOwned = state.players.some(p => p.properties.includes(player.position));
            if (isOwned)
                throw new Error('Property already owned');
            if (player.money < tile.price)
                throw new Error('Insufficient funds');
            player.money -= tile.price;
            player.properties.push(player.position);
            state.log.push(`${player.username} purchased ${tile.name} for $${tile.price}.`);
            yield redisClient_1.default.set(`room:${roomId}`, JSON.stringify(state));
            return state;
        });
    }
    static calculateRent(state, tileIndex, landlord) {
        const tile = board_json_1.default[tileIndex];
        if (tile.type === 'property') {
            // Basic rent for now (index 0 of rent array)
            return tile.rent[0];
        }
        if (tile.type === 'railroad') {
            const ownedRailroads = landlord.properties.filter(id => board_json_1.default[id].type === 'railroad').length;
            return tile.rent[ownedRailroads - 1] || 25;
        }
        return 10; // Basic utility rent
    }
}
exports.GameEngine = GameEngine;
