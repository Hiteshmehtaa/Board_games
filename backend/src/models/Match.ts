import mongoose, { Schema, Document } from 'mongoose';

export interface IMatch extends Document {
  roomCode: string;
  players: string[];
  winner?: string;
  history: any[];
  status: 'active' | 'completed' | 'abandoned';
  createdAt: Date;
}

const MatchSchema: Schema = new Schema({
  roomCode: { type: String, required: true },
  players: [{ type: String }],
  winner: { type: String },
  history: { type: Array, default: [] },
  status: { type: String, enum: ['active', 'completed', 'abandoned'], default: 'active' },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model<IMatch>('Match', MatchSchema);
