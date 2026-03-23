import redisClient from '../redisClient';
import boardConfig from '../config/board.json';

export interface Player {
  id: string; // socket id
  username: string;
  ready: boolean;
  position: number;
  money: number;
  properties: number[];
  inJail: boolean;
  jailTurns: number;
}

export interface GameState {
  roomId: string;
  host: string;
  status: 'waiting' | 'playing' | 'finished';
  players: Player[];
  turnIndex: number;
  board: typeof boardConfig;
  log: string[];
}

export class GameEngine {
  
  static async startMatch(roomId: string): Promise<GameState | null> {
    const data = await redisClient.get(`room:${roomId}`);
    if (!data) return null;
    
    let state: GameState = JSON.parse(data);
    
    if (state.players.length < 1) {
      throw new Error('Not enough players to start');
    }
    
    // Initialize players
    state.status = 'playing';
    state.turnIndex = 0;
    state.log = ['Game has started!'];
    state.players = state.players.map(p => ({
      ...p,
      position: 0,
      money: 1500,
      properties: [],
      inJail: false,
      jailTurns: 0
    }));
    state.board = boardConfig;
    
    await redisClient.set(`room:${roomId}`, JSON.stringify(state));
    return state;
  }

  static async rollDice(roomId: string, playerId: string): Promise<{ state: GameState, roll: number[] } | null> {
    const data = await redisClient.get(`room:${roomId}`);
    if (!data) return null;
    let state: GameState = JSON.parse(data);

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

    state.log.push(`${activePlayer.username} rolled ${d1} and ${d2}, landed on ${boardConfig[activePlayer.position].name}.`);

    const currentTile = boardConfig[activePlayer.position];
    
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

    await redisClient.set(`room:${roomId}`, JSON.stringify(state));
    return { state, roll: [d1, d2] };
  }

  static async endTurn(roomId: string): Promise<GameState | null> {
    const data = await redisClient.get(`room:${roomId}`);
    if (!data) return null;
    let state: GameState = JSON.parse(data);

    state.turnIndex = (state.turnIndex + 1) % state.players.length;
    state.log.push(`Turn ended. It is now ${state.players[state.turnIndex].username}'s turn.`);

    await redisClient.set(`room:${roomId}`, JSON.stringify(state));
    return state;
  }

  static async buyProperty(roomId: string, playerId: string): Promise<GameState | null> {
    const data = await redisClient.get(`room:${roomId}`);
    if (!data) return null;
    let state: GameState = JSON.parse(data);

    // We check the PREVIOUS player's position because rollDice advances the turn index
    // Wait, that's not ideal. Let's change rollDice to NOT advance turn index immediately, 
    // or provide an 'end_turn' event. Standard Monopoly is: Roll -> Action -> End Turn.
    
    // For now, let's look for the player whose turn it just WAS (the person who just landed)
    // Actually, better to keep turnIndex on the current player until they hit 'End Turn'.
    const player = state.players.find(p => p.id === playerId);
    if (!player) return null;

    const tile = boardConfig[player.position] as any;
    if (!['property', 'railroad', 'utility'].includes(tile.type)) {
      throw new Error('This tile cannot be purchased');
    }

    // Check if already owned
    const isOwned = state.players.some(p => p.properties.includes(player.position));
    if (isOwned) throw new Error('Property already owned');

    if (player.money < tile.price) throw new Error('Insufficient funds');

    player.money -= tile.price;
    player.properties.push(player.position);
    state.log.push(`${player.username} purchased ${tile.name} for $${tile.price}.`);

    await redisClient.set(`room:${roomId}`, JSON.stringify(state));
    return state;
  }

  private static calculateRent(state: GameState, tileIndex: number, landlord: Player): number {
    const tile = boardConfig[tileIndex] as any;
    if (tile.type === 'property') {
      // Basic rent for now (index 0 of rent array)
      return tile.rent[0];
    }
    if (tile.type === 'railroad') {
      const ownedRailroads = landlord.properties.filter(id => boardConfig[id].type === 'railroad').length;
      return tile.rent[ownedRailroads - 1] || 25;
    }
    return 10; // Basic utility rent
  }
}
