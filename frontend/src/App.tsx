import { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { motion, useAnimation, AnimatePresence } from 'framer-motion';

const socket: Socket = io('http://localhost:4000');

// ── Types ──────────────────────────────────────────────────────────────────────
type Side = 'top' | 'bottom' | 'left' | 'right' | 'corner';
type TileType = 'city' | 'property' | 'airport' | 'railroad' | 'water' | 'electric' | 'utility' | 'surprise' | 'treasure' | 'tax' | 'start' | 'jail' | 'gotojail' | 'vacation';

interface BoardTileData {
  id: number;
  type: TileType;
  side: Side;
  name: string;
  price?: number;
  flag?: string;
  color?: string;
  owned?: string;
}

// ── Special tile icon map ──────────────────────────────────────────────────────
const SPECIAL_ICONS: Record<TileType, string> = {
  property: '',
  city: '',
  airport:   '✈️',
  railroad:  '✈️',
  water:     '💧',
  electric:  '⚡',
  utility:   '🔌',
  surprise:  '❓',
  treasure:  '💰',
  tax:       '💸',
  start:     '🚀',
  jail:      '🔒',
  gotojail:  '🚔',
  vacation:  '🌴',
};

// ── Player avatar colours ──────────────────────────────────────────────────────
const PLAYER_COLORS = ['#00c2ff','#b56dff','#fbbf24','#34d399','#f87171','#818cf8'];

// ── Dice helpers ───────────────────────────────────────────────────────────────
// boolean shorthands — MUST be declared before DOT_LAYOUTS
const F = false, T = true;

const DOT_LAYOUTS: Record<number, boolean[][]> = {
  1: [[F,F,F],[F,T,F],[F,F,F]],
  2: [[F,F,T],[F,F,F],[T,F,F]],
  3: [[F,F,T],[F,T,F],[T,F,F]],
  4: [[T,F,T],[F,F,F],[T,F,T]],
  5: [[T,F,T],[F,T,F],[T,F,T]],
  6: [[T,F,T],[T,F,T],[T,F,T]],
};

// ── Flag Helper (Emoji to CDN URL) ───────────────────────────────────────────
const getFlagUrl = (emoji: string) => {
  if (!emoji) return null;
  const codes = [...emoji].map(c => c.codePointAt(0)! - 127397);
  if (codes.length < 2) return null;
  const iso = codes.map(c => String.fromCharCode(c + 32)).join(''); // 65+32=97 (a), 66+32=98 (b)...
  return `https://flagcdn.com/w80/${iso}.png`;
};

// Face values mapped to the specific CSS transforms in the element mapping
const FACE_VALUES = [1, 2, 3, 4, 5, 6];

const Dice3D = ({ value, rolling }: { value: number; rolling: boolean; blue?: boolean }) => {
  const ctrl = useAnimation();
  useEffect(() => {
    const f: Record<number, {rotateX:number, rotateY:number}> = {
      1: { rotateX: 0, rotateY: 0 },
      2: { rotateX: 0, rotateY: 180 },
      3: { rotateX: 0, rotateY: -90 },
      4: { rotateX: 0, rotateY: 90 },
      5: { rotateX: -90, rotateY: 0 },
      6: { rotateX: 90, rotateY: 0 }
    };
    
    const target = f[value] || f[1];
    
    if (rolling) {
      // When rolling starts, animate to the target face but add multiple spins (1080deg = 3 full rotations)
      ctrl.start({ 
        rotateX: [(target.rotateX % 360) - 720, target.rotateX], 
        rotateY: [(target.rotateY % 360) - 720, target.rotateY], 
        transition: { duration: 1.2, ease: 'easeOut' } 
      });
    } else {
      // Just visually spring to destination if simply mounting or sitting idle
      ctrl.start({ ...target, transition: { type: 'spring', stiffness: 300, damping: 20 } });
    }
  }, [value, rolling, ctrl]);

  const bgStyles: React.CSSProperties = {
    background: '#ffffff',
    border: '1px solid rgba(0,0,0,0.1)',
    boxShadow: 'inset 0 -4px 8px rgba(0,0,0,0.1), inset 0 4px 8px rgba(255,255,255,0.8)',
  };
  const dotC = { bg:'#222222', shadow:'none' };

  return (
    <div style={{ perspective:'1000px', width:64, height:64, filter:'drop-shadow(0 20px 40px rgba(0,0,0,0.4))' }}>
      <motion.div animate={ctrl} style={{ width:'100%', height:'100%', position:'relative', transformStyle:'preserve-3d' }}>
        {(['translateZ(32px)','rotateY(180deg) translateZ(32px)','rotateY(90deg) translateZ(32px)','rotateY(-90deg) translateZ(32px)','rotateX(90deg) translateZ(32px)','rotateX(-90deg) translateZ(32px)'] as const).map((transform, fi) => {
          const dots = DOT_LAYOUTS[FACE_VALUES[fi]] || DOT_LAYOUTS[1];
          return (
            <div key={fi} style={{ position:'absolute', width:64, height:64, borderRadius:12, backfaceVisibility:'hidden', transform, display:'grid', placeItems:'center', ...bgStyles }}>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gridTemplateRows:'repeat(3,1fr)', gap:4, width:40, height:40 }}>
                {dots.flat().map((on, i) => (
                  <div key={i} style={{ width:10, height:10, borderRadius:'50%', background: on ? dotC.bg : 'transparent' }} />
                ))}
              </div>
            </div>
          );
        })}
      </motion.div>
    </div>
  );
};

// Price badge component
const PriceBadge = ({ price }: { price: number }) => (
  <div style={{ padding:'2px 6px', borderRadius:20, background:'rgba(255,255,255,0.08)', backdropFilter:'blur(4px)', border:'1px solid rgba(255,255,255,0.15)', fontSize:8, fontWeight:700, color:'#e2e8f0', letterSpacing:'0.02em', boxShadow:'0 2px 4px rgba(0,0,0,0.3)', whiteSpace:'nowrap' }}>
    ${price}
  </div>
);

// ── Side-aware Tile Components ────────────────────────────────────────────────

// Flag badge (overlaps tile boundary)
const Flag = ({ flag, side }: { flag: string; side: Side }) => {
  const url = getFlagUrl(flag);
  if (!url) return null;
  const base: React.CSSProperties = {
    position: 'absolute',
    width: 18,
    height: 18,
    filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.6))',
    zIndex: 200,
    userSelect: 'none',
    pointerEvents: 'none',
    borderRadius: '50%',
    objectFit: 'cover',
    border: '1.5px solid rgba(255,255,255,0.2)',
  };
  const pos: Record<Side, React.CSSProperties> = {
    top:    { bottom: -9, left: '50%', transform: 'translateX(-50%)' },
    bottom: { top: -9,    left: '50%', transform: 'translateX(-50%)' },
    left:   { right: -9,  top:  '50%', transform: 'translateY(-50%)' },
    right:  { left: -9,   top:  '50%', transform: 'translateY(-50%)' },
    corner: {},
  };
  return <img src={url} style={{ ...base, ...pos[side] }} alt={flag} />;
};

// Top-row city: price top, name bottom, flag overlaps bottom
const TopTile = ({ tile, owned, players }: { tile: BoardTileData; owned?: string; players: any[] }) => {
  const here = players.filter(p => p.position === tile.id);
  const ownerColor = owned ? PLAYER_COLORS[parseInt(owned, 36) % 6] : undefined;
  const bgColor = ownerColor ? `linear-gradient(135deg, ${ownerColor}40, rgba(31,36,48,0.9))` : 'rgba(31,36,48,1)';
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-between overflow-visible"
      style={{ background: bgColor, padding:'6px 2px 10px', borderRadius:8, border: ownerColor ? `2px solid ${ownerColor}` : '1px solid rgba(255,255,255,0.08)', boxShadow: ownerColor ? `inset 0 0 12px ${ownerColor}40, 0 4px 8px rgba(0,0,0,0.2)` : '0 4px 8px rgba(0,0,0,0.2)', transition:'all 0.2s', cursor:'pointer' }}>
      {tile.color && <div style={{ position:'absolute', top:0, left:0, right:0, height:12, background:tile.color, borderTopLeftRadius:6, borderTopRightRadius:6 }} />}
      <div style={{ position:'absolute', top: 2, left:'50%', transform:'translateX(-50%)', zIndex:10 }}>
        {tile.price && <PriceBadge price={tile.price} />}
      </div>
      <div className="flex-1 flex flex-col items-center justify-center gap-1" style={{ zIndex:5, marginTop: tile.price ? 10 : 0 }}>
        {tile.type !== 'city' && tile.type !== 'property' && <span style={{ fontSize:15 }}>{SPECIAL_ICONS[tile.type]}</span>}
        <span style={{ fontSize:8, fontWeight:700, color:'#f8fafc', fontFamily:'Outfit,sans-serif', textAlign:'center', textTransform:'uppercase', letterSpacing:'0.04em', lineHeight:1 }}>{tile.name}</span>
      </div>
      {tile.flag && <Flag flag={tile.flag} side="top" />}
      {here.length > 0 && <TokenOverlay tokens={here} />}
    </div>
  );
};

// Bottom-row city: flag overlaps top, name mid, price bottom
const BottomTile = ({ tile, owned, players }: { tile: BoardTileData; owned?: string; players: any[] }) => {
  const here = players.filter(p => p.position === tile.id);
  const ownerColor = owned ? PLAYER_COLORS[parseInt(owned, 36) % 6] : undefined;
  const bgColor = ownerColor ? `linear-gradient(135deg, ${ownerColor}40, rgba(31,36,48,0.9))` : 'rgba(31,36,48,1)';
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-between overflow-visible"
      style={{ background: bgColor, padding:'10px 2px 6px', borderRadius:8, border: ownerColor ? `2px solid ${ownerColor}` : '1px solid rgba(255,255,255,0.08)', boxShadow: ownerColor ? `inset 0 0 12px ${ownerColor}40, 0 4px 8px rgba(0,0,0,0.2)` : '0 4px 8px rgba(0,0,0,0.2)', transition:'all 0.2s', cursor:'pointer' }}>
      {tile.color && <div style={{ position:'absolute', bottom:0, left:0, right:0, height:12, background:tile.color, borderBottomLeftRadius:6, borderBottomRightRadius:6 }} />}
      {tile.flag && <Flag flag={tile.flag} side="bottom" />}
      <div className="flex-1 flex flex-col items-center justify-center gap-1" style={{ zIndex:5, marginBottom: tile.price ? 10 : 0 }}>
        <span style={{ fontSize:8, fontWeight:700, color:'#f8fafc', fontFamily:'Outfit,sans-serif', textAlign:'center', textTransform:'uppercase', letterSpacing:'0.04em', lineHeight:1 }}>{tile.name}</span>
        {tile.type !== 'city' && tile.type !== 'property' && <span style={{ fontSize:15 }}>{SPECIAL_ICONS[tile.type]}</span>}
      </div>
      <div style={{ position:'absolute', bottom: 2, left:'50%', transform:'translateX(-50%)', zIndex:10 }}>
        {tile.price && <PriceBadge price={tile.price} />}
      </div>
      {here.length > 0 && <TokenOverlay tokens={here} />}
    </div>
  );
};

// Left-column: text vertical (bottom→top), flag overlaps right
const LeftTile = ({ tile, owned, players }: { tile: BoardTileData; owned?: string; players: any[] }) => {
  const here = players.filter(p => p.position === tile.id);
  const ownerColor = owned ? PLAYER_COLORS[parseInt(owned, 36) % 6] : undefined;
  const bgColor = ownerColor ? `linear-gradient(135deg, ${ownerColor}40, rgba(31,36,48,0.9))` : 'rgba(31,36,48,1)';
  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-visible"
      style={{ background: bgColor, borderRadius:8, border: ownerColor ? `2px solid ${ownerColor}` : '1px solid rgba(255,255,255,0.08)', boxShadow: ownerColor ? `inset 0 0 12px ${ownerColor}40, 0 4px 8px rgba(0,0,0,0.2)` : '0 4px 8px rgba(0,0,0,0.2)', transition:'all 0.2s', cursor:'pointer' }}>
      {tile.color && <div style={{ position:'absolute', top:0, bottom:0, left:0, width:12, background:tile.color, borderTopLeftRadius:6, borderBottomLeftRadius:6 }} />}
      <div style={{ position:'absolute', left: 2, top:'50%', transform:'translateY(-50%) rotate(90deg)', transformOrigin:'center', zIndex:10 }}>
        {tile.price && <PriceBadge price={tile.price} />}
      </div>
      <div className="flex flex-col items-center justify-center" style={{ zIndex:5, transform:'rotate(90deg)', width:'50px', marginLeft: tile.price ? '12px' : '0' }}>
        {tile.type !== 'city' && tile.type !== 'property' && <span style={{ fontSize:15, marginBottom:2 }}>{SPECIAL_ICONS[tile.type]}</span>}
        <span style={{ fontSize:8, fontWeight:700, color:'#f8fafc', fontFamily:'Outfit,sans-serif', textAlign:'center', textTransform:'uppercase', letterSpacing:'0.04em', lineHeight:1 }}>{tile.name}</span>
      </div>
      {tile.flag && <Flag flag={tile.flag} side="left" />}
      {here.length > 0 && <TokenOverlay tokens={here} />}
    </div>
  );
};

// Right-column city: flag left, name mid, price right
const RightTile = ({ tile, owned, players }: { tile: BoardTileData; owned?: string; players: any[] }) => {
  const here = players.filter(p => p.position === tile.id);
  const ownerColor = owned ? PLAYER_COLORS[parseInt(owned, 36) % 6] : undefined;
  const bgColor = ownerColor ? `linear-gradient(135deg, ${ownerColor}40, rgba(31,36,48,0.9))` : 'rgba(31,36,48,1)';
  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-visible"
      style={{ background: bgColor, borderRadius:8, border: ownerColor ? `2px solid ${ownerColor}` : '1px solid rgba(255,255,255,0.08)', boxShadow: ownerColor ? `inset 0 0 12px ${ownerColor}40, 0 4px 8px rgba(0,0,0,0.2)` : '0 4px 8px rgba(0,0,0,0.2)', transition:'all 0.2s', cursor:'pointer' }}>
      {tile.color && <div style={{ position:'absolute', top:0, bottom:0, right:0, width:12, background:tile.color, borderTopRightRadius:6, borderBottomRightRadius:6 }} />}
      {tile.flag && <Flag flag={tile.flag} side="right" />}
      <div className="flex flex-col items-center justify-center" style={{ zIndex:5, transform:'rotate(-90deg)', width:'50px', marginRight: tile.price ? '12px' : '0' }}>
        {tile.type !== 'city' && tile.type !== 'property' && <span style={{ fontSize:15, marginBottom:2 }}>{SPECIAL_ICONS[tile.type]}</span>}
        <span style={{ fontSize:8, fontWeight:700, color:'#f8fafc', fontFamily:'Outfit,sans-serif', textAlign:'center', textTransform:'uppercase', letterSpacing:'0.04em', lineHeight:1 }}>{tile.name}</span>
      </div>
      <div style={{ position:'absolute', right: 2, top:'50%', transform:'translateY(-50%) rotate(-90deg)', transformOrigin:'center', zIndex:10 }}>
        {tile.price && <PriceBadge price={tile.price} />}
      </div>
      {here.length > 0 && <TokenOverlay tokens={here} />}
    </div>
  );
};

// Corner tile
const CornerTile = ({ tile, players }: { tile: BoardTileData; players: any[] }) => {
  const here = players.filter(p => p.position === tile.id);
  const getCornerColor = (type: TileType) => {
    switch(type) {
      case 'start': return 'linear-gradient(135deg, #a3d93b, #7bb820)';
      case 'gotojail': return 'linear-gradient(135deg, #f87171, #dc2626)';
      case 'vacation': return 'linear-gradient(135deg, #38bdf8, #0284c7)';
      case 'jail': return 'linear-gradient(135deg, #475569, #334155)';
      default: return 'linear-gradient(135deg,#1a2540,#131d30)';
    }
  };
  const isColor = ['start', 'gotojail', 'vacation', 'jail'].includes(tile.type);
  const textColor = isColor ? '#ffffff' : '#94a3b8';
  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center text-center"
      style={{ background: getCornerColor(tile.type), borderRadius:8, border: '1px solid rgba(255,255,255,0.2)', boxShadow:'0 4px 12px rgba(0,0,0,0.4), inset 0 2px 4px rgba(255,255,255,0.2)', padding:'6px 4px', textShadow: isColor ? '0 2px 4px rgba(0,0,0,0.4)' : 'none' }}>
      <span style={{ fontSize:26, lineHeight:1, marginBottom:4, filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.4))' }}>{SPECIAL_ICONS[tile.type]}</span>
      <p style={{ fontSize:8, fontWeight:800, textTransform:'uppercase', letterSpacing:'0.06em', color: textColor, fontFamily:'Outfit,sans-serif', lineHeight:1.2 }}>{tile.name}</p>
      {here.length > 0 && <TokenOverlay tokens={here} />}
    </div>
  );
};

// Player Token Overlay
const TokenOverlay = ({ tokens }: { tokens: any[] }) => (
  <div style={{ position:'absolute', inset:0, display:'flex', flexWrap:'wrap', alignItems:'center', justifyContent:'center', gap:4, background:'none', pointerEvents:'none', zIndex:30, padding:4 }}>
    {tokens.map((p, i) => (
      <motion.div key={p.id} initial={{ scale:0 }} animate={{ scale:1 }}
        style={{ width:22, height:22, borderRadius:'50%', background:PLAYER_COLORS[i % 6], border:'2px solid rgba(255,255,255,0.9)', boxShadow:`0 4px 10px rgba(0,0,0,0.5)`, position:'relative', display:'flex', alignItems:'center', justifyContent:'center' }}>
        {/* Eyes like Richup */}
        <div style={{ display:'flex', gap:2, marginTop:-2 }}>
          <div style={{ width:4, height:4, background:'white', borderRadius:'50%', position:'relative' }}>
            <div style={{ width:2, height:2, background:'black', borderRadius:'50%', position:'absolute', top:1, right:0 }} />
          </div>
          <div style={{ width:4, height:4, background:'white', borderRadius:'50%', position:'relative' }}>
            <div style={{ width:2, height:2, background:'black', borderRadius:'50%', position:'absolute', top:1, left:0 }} />
          </div>
        </div>
      </motion.div>
    ))}
  </div>
);

// ── Side-aware tile renderer ──────────────────────────────────────────────────
const renderTile = (tile: BoardTileData, players: any[], owned?: string) => {
  const props = { tile, players, owned };
  const genericTypes = ['city', 'property', 'airport', 'railroad', 'water', 'electric', 'utility', 'surprise', 'treasure', 'tax'];
  if (!genericTypes.includes(tile.type)) {
    return <CornerTile tile={tile} players={players} />;
  }
  switch (tile.side) {
    case 'top':    return <TopTile    {...props} />;
    case 'bottom': return <BottomTile {...props} />;
    case 'left':   return <LeftTile   {...props} />;
    case 'right':  return <RightTile  {...props} />;
    default:       return <TopTile    {...props} />;
  }
};

// ── Static board layout (used when server board doesn't have side info) ────────
const enrichTile = (tile: any, idx: number): BoardTileData => {
  let side: Side = 'top';
  if (idx === 0 || idx === 10 || idx === 20 || idx === 30) side = 'corner';
  else if (idx < 10)   side = 'top';
  else if (idx < 20)   side = 'right';
  else if (idx < 30)   side = 'bottom';
  else                  side = 'left';

  return {
    id: idx,
    type: tile.type || 'city',
    side,
    name: tile.name || '',
    price: tile.price,
    flag: tile.flag,
    color: tile.color,
  };
};

// Corner map: board idx → corner def
// Rotated: START at idx=0 (top-left), JAIL at idx=10 (top-right), VACATION at idx=20 (bottom-right), GO TO JAIL at idx=30 (bottom-left)
const CORNER_OVERRIDES: Record<number, Partial<BoardTileData>> = {
  0:  { type: 'start',    name: 'START',        side: 'corner' },
  10: { type: 'jail',     name: 'DETENTION',    side: 'corner' },
  20: { type: 'vacation', name: 'FREE PARKING', side: 'corner' },
  30: { type: 'gotojail', name: 'GO TO JAIL',   side: 'corner' },
};

// ── Player card ───────────────────────────────────────────────────────────────
const PlayerCard = ({ player, index, isActive, isSelf }: { player: any; index: number; isActive: boolean; isSelf: boolean }) => (
  <motion.div layout initial={{ y:8, opacity:0 }} animate={{ y:0, opacity: isActive ? 1 : 0.7 }}
    style={{ background:'linear-gradient(145deg,#1f2d45,#17253a)', borderRadius:14, border: isActive ? '1px solid rgba(195,245,255,0.15)' : '1px solid rgba(255,255,255,0.05)', boxShadow: isActive ? '0 0 20px rgba(195,245,255,0.05), 0 4px 16px rgba(0,0,0,0.35)' : '0 4px 16px rgba(0,0,0,0.3)', padding:14, position:'relative', overflow:'hidden', transition:'all 0.3s' }}>
    {isActive && <div style={{ position:'absolute', top:0, left:0, right:0, height:1, background:'linear-gradient(90deg,transparent,rgba(195,245,255,0.4),transparent)' }} />}
    
    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
      <div style={{ width:40, height:40, borderRadius:'50%', border: isActive ? '2px solid rgba(195,245,255,0.5)' : '2px solid rgba(255,255,255,0.1)', background:PLAYER_COLORS[index%6], display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700, fontSize:15, color:'#fff', fontFamily:'Outfit,sans-serif', flexShrink:0 }}>
        {/* Eyes like Richup */}
        <div style={{ display:'flex', gap:4, marginTop:-4 }}>
          <div style={{ width:8, height:8, background:'white', borderRadius:'50%', position:'relative' }}>
            <div style={{ width:4, height:4, background:'black', borderRadius:'50%', position:'absolute', top:2, right:0 }} />
          </div>
          <div style={{ width:8, height:8, background:'white', borderRadius:'50%', position:'relative' }}>
            <div style={{ width:4, height:4, background:'black', borderRadius:'50%', position:'absolute', top:2, left:0 }} />
          </div>
        </div>
      </div>
      <div style={{ minWidth:0 }}>
        <p style={{ fontWeight:600, fontSize:13, color: isActive ? '#c3f5ff' : '#e2e8f0', fontFamily:'Outfit,sans-serif', margin:0, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{player.username}</p>
        <p style={{ fontSize:11, color:'#475569', margin:'2px 0 0', fontFamily:'Inter,sans-serif' }}>Balance: <span style={{ color:'#fbbf24', fontWeight:500 }}>${player.money?.toLocaleString()}</span></p>
      </div>
      {isActive && (
        <div style={{ marginLeft:'auto', fontSize:9, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:'#c3f5ff', background:'rgba(195,245,255,0.08)', border:'1px solid rgba(195,245,255,0.2)', borderRadius:99, padding:'3px 8px', whiteSpace:'nowrap', fontFamily:'Outfit,sans-serif' }}>
          {isSelf ? '🎲 Your Turn' : 'Active'}
        </div>
      )}
    </div>
  </motion.div>
);

// ── APP ───────────────────────────────────────────────────────────────────────
export default function App() {
  const [username, setUsername]         = useState('');
  const [roomCode,  setRoomCode]        = useState('');
  const [inLobby,   setInLobby]         = useState(false);
  const [lobbyPlayers, setLobbyPlayers] = useState<any[]>([]);
  const [gameState, setGameState]       = useState<any>(null);
  const [roll,      setRoll]            = useState([4, 3]);
  const [rolling,   setRolling]         = useState(false);
  const rollingRef = useRef(false);
  const pendingStateRef = useRef<any>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [visualPositions, setVisualPositions] = useState<Record<string, number>>({});

  const playStepSound = () => {
    try {
      if (!audioCtxRef.current) {
        const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioContext) return;
        audioCtxRef.current = new AudioContext();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(600, ctx.currentTime);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.1);
    } catch(e) {}
  };

  useEffect(() => {
    socket.on('player_joined', d  => setLobbyPlayers(d.players));
    socket.on('game_started',  s  => setGameState(s));
    
    socket.on('state_update',  s  => {
      if (rollingRef.current) {
        pendingStateRef.current = s;
      } else {
        setGameState(s);
      }
    });

    socket.on('dice_rolled',   d  => {
      rollingRef.current = true;
      setRoll(d.roll); // Update dice outcome instantly so 3D model knows where to land
      setRolling(true);
      setTimeout(() => { 
        setRolling(false); 
        rollingRef.current = false;
        if (pendingStateRef.current) {
          setGameState(pendingStateRef.current);
          pendingStateRef.current = null;
        }
      }, 1500); // Wait strictly enough to clearly finish dice animation
    });

    return () => void ['player_joined','game_started','state_update','dice_rolled'].forEach(e => socket.off(e));
  }, []); // Remove rolling dependency so we don't re-bind continuously

  // Initialize visual positions
  useEffect(() => {
    if (gameState?.players) {
      setVisualPositions(prev => {
        const next = { ...prev };
        gameState.players.forEach((p: any) => {
          if (next[p.id] === undefined) next[p.id] = p.position;
        });
        return next;
      });
    }
  }, [gameState]);

  // Smooth step-by-step animation logic
  useEffect(() => {
    if (!gameState) return;
    const timer = setInterval(() => {
      setVisualPositions(prev => {
        let changed = false;
        const next = { ...prev };
        gameState.players.forEach((p: any) => {
          const target = p.position;
          let current = next[p.id];
          if (current !== undefined && current !== target) {
            // Jump instantly if going to jail or large distance backwards (like sent to jail from 30 -> 10)
            if (target === 10 && current > 20) {
              next[p.id] = target;
            } else {
              // Otherwise step forward
              next[p.id] = (current + 1) % 40;
            }
            changed = true;
          }
        });
        if (changed) playStepSound();
        return changed ? next : prev;
      });
    }, 250); // Hop every 250ms (a bit slower and punchier)
    return () => clearInterval(timer);
  }, [gameState]);

  const animatedPlayers = gameState?.players.map((p: any) => ({
    ...p,
    position: visualPositions[p.id] !== undefined ? visualPositions[p.id] : p.position
  })) || [];

  const createRoom = () => {
    if (!username) return alert('Callsign required');
    socket.emit('create_room', { username }, (r: any) => {
      if (r.success) { setRoomCode(r.roomCode); setInLobby(true); setLobbyPlayers(r.gameState.players); }
      else alert(r.error);
    });
  };
  const joinRoom  = () => {
    if (!username || !roomCode) return alert('Fill both fields');
    socket.emit('join_room', { roomCode, username }, (r: any) => {
      if (r.success) { setInLobby(true); setLobbyPlayers(r.gameState.players); }
      else alert(r.error);
    });
  };
  const startGame = () => socket.emit('start_game',   { roomCode });
  const rollDice  = () => { if (!rolling) socket.emit('roll_dice', { roomCode }); };
  const buyProp   = () => socket.emit('buy_property', { roomCode });
  const endTurn   = () => socket.emit('end_turn',     { roomCode });

  // ── Grid position helper ──────────────────────────────────────────────────
  const gp = (idx: number) => {
    if (idx <= 10)  return { gridRow:1,           gridColumn: idx + 1 };
    if (idx <= 20)  return { gridRow: idx - 9,    gridColumn: 11 };
    if (idx <= 30)  return { gridRow: 11,         gridColumn: 11 - (idx - 20) };
    return               { gridRow: 11-(idx-30),  gridColumn: 1 };
  };

  // ══════════════════════════════════════════════════════════════════════════════
  // GAME VIEW
  // ══════════════════════════════════════════════════════════════════════════════
  if (gameState) {
    const active = gameState.players[gameState.turnIndex];
    const myTurn = active?.id === socket.id;

    // Enrich board tiles with side + type overrides
    const board: BoardTileData[] = (gameState.board || []).map((rawTile: any, idx: number) => {
      const ownedBy = gameState.players.find((p: any) => p.properties.includes(idx))?.id;
      const enriched = enrichTile(rawTile, idx);
      return {
        ...enriched,
        ...(CORNER_OVERRIDES[idx] || {}),
        flag: rawTile.flag || enriched.flag, // double check
        owned: ownedBy,
      };
    });

    return (
      <div style={{ height:'100vh', display:'flex', flexDirection:'column', overflow:'hidden', background:'linear-gradient(160deg,#1c2135 0%,#0f1424 100%)', fontFamily:'Inter,sans-serif' }}>

        {/* Top Bar */}
        <header style={{ height:52, flexShrink:0, display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 24px', background:'rgba(12,18,32,0.9)', backdropFilter:'blur(20px)', borderBottom:'1px solid rgba(255,255,255,0.06)', zIndex:50 }}>
          <div style={{ display:'flex', alignItems:'center', gap:24 }}>
            <h1 style={{ fontSize:18, fontWeight:800, letterSpacing:'-0.03em', color:'#e2e8f0', fontStyle:'italic', fontFamily:'Outfit,sans-serif', margin:0 }}>ETHEREAL VAULT</h1>
            <span style={{ fontSize:11, fontWeight:600, letterSpacing:'0.15em', textTransform:'uppercase', color:'#00c2ff', borderBottom:'1px solid #00c2ff', paddingBottom:2 }}>Room #{roomCode}</span>
          </div>
          {active && (
            <div style={{ display:'flex', alignItems:'center', gap:8, background:'rgba(255,255,255,0.04)', borderRadius:99, padding:'4px 12px 4px 8px', border:'1px solid rgba(255,255,255,0.07)' }}>
              <span style={{ width:6, height:6, borderRadius:'50%', background:'#00c2ff', boxShadow:'0 0 8px #00c2ff', display:'inline-block', animation:'pulse 2s infinite' }} />
              <span style={{ fontSize:11, color:'#94a3b8', fontFamily:'Outfit,sans-serif' }}>{active.username}'s turn</span>
            </div>
          )}
        </header>

        <div style={{ display:'flex', flex:1, overflow:'hidden' }}>

          {/* Left Nav */}
          <aside style={{ width:68, flexShrink:0, display:'flex', flexDirection:'column', alignItems:'center', paddingTop:16, paddingBottom:16, gap:4, background:'rgba(15,21,36,0.95)', backdropFilter:'blur(20px)', borderRight:'1px solid rgba(255,255,255,0.05)', zIndex:40 }}>
            {[{icon:'grid_view',label:'Board',active:true},{icon:'inventory_2',label:'Items',active:false},{icon:'group',label:'Social',active:false},{icon:'account_balance',label:'Vault',active:false}].map(item => (
              <button key={item.icon} style={{ width:52, display:'flex', flexDirection:'column', alignItems:'center', gap:3, padding:'10px 4px', borderRadius:10, border:'none', cursor:'pointer', transition:'all 0.15s', background: item.active ? 'rgba(0,194,255,0.1)' : 'transparent', color: item.active ? '#00c2ff' : '#334155', borderRight: item.active ? '2px solid #00c2ff' : '2px solid transparent' }}>
                <span className="material-symbols-outlined" style={{ fontSize:20 }}>{item.icon}</span>
                <span style={{ fontSize:8, fontWeight:600, textTransform:'uppercase', letterSpacing:'0.1em', fontFamily:'Outfit,sans-serif' }}>{item.label}</span>
              </button>
            ))}
          </aside>

          {/* Players Panel */}
          <section style={{ width:240, flexShrink:0, display:'flex', flexDirection:'column', gap:10, padding:14, overflowY:'auto', background:'rgba(12,18,32,0.6)', borderRight:'1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
              <span style={{ width:6, height:6, borderRadius:'50%', background:'#00c2ff', display:'inline-block' }} />
              <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.15em', color:'#475569', fontFamily:'Outfit,sans-serif' }}>Live Players</span>
            </div>
            <AnimatePresence>
              {gameState.players.map((p: any, i: number) => (
                <PlayerCard key={p.id} player={p} index={i} isActive={i===gameState.turnIndex} isSelf={p.id===socket.id} />
              ))}
            </AnimatePresence>
          </section>

          {/* Board Area */}
          <section className="board-area" style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', padding:40, overflow:'auto', position:'relative' }}>
            {/* Ambient glows */}
            <div style={{ position:'absolute', top:'10%', left:'20%', width:300, height:300, borderRadius:'50%', background:'radial-gradient(circle,rgba(0,194,255,0.04),transparent 70%)', filter:'blur(60px)', pointerEvents:'none' }} />
            <div style={{ position:'absolute', bottom:'10%', right:'20%', width:300, height:300, borderRadius:'50%', background:'radial-gradient(circle,rgba(181,109,255,0.04),transparent 70%)', filter:'blur(80px)', pointerEvents:'none' }} />

            {/* 11×11 board — slightly larger */}
            <div style={{ display:'grid', gridTemplateColumns:'minmax(0,1.3fr) repeat(9,minmax(0,1fr)) minmax(0,1.3fr)', gridTemplateRows:'minmax(0,1.3fr) repeat(9,minmax(0,1fr)) minmax(0,1.3fr)', gap:4, width:'100%', maxWidth: '850px', minWidth: '650px', aspectRatio:'1/1', overflow:'visible' }}>
              
              {board.map((tile, idx) => (
                <div key={idx} style={{ ...gp(idx), overflow:'visible', display:'flex', zIndex: (tile.side==='corner'?5:10) }}>
                  {renderTile(tile, animatedPlayers, tile.owned)}
                </div>
              ))}

              {/* Center Vault */}
              <div style={{ gridColumn:'2/11', gridRow:'2/11', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', position:'relative', borderRadius:18, background:'radial-gradient(ellipse at center, rgba(31,41,55,0.4) 0%, rgba(12,18,32,0.8) 100%)', border:'1px solid rgba(255,255,255,0.04)', boxShadow:'inset 0 0 80px rgba(0,0,0,0.6)' }}>
                
                {/* Dot grid */}
                <div style={{ position:'absolute', inset:0, backgroundImage:'radial-gradient(#1e293b 1px,transparent 1px)', backgroundSize:'28px 28px', opacity:0.5, borderRadius:18, pointerEvents:'none' }} />

                {/* Vignette */}
                <div style={{ position:'absolute', inset:0, background:'radial-gradient(ellipse at center,transparent 40%,rgba(12,18,32,0.7) 100%)', borderRadius:18, pointerEvents:'none' }} />

                {/* Ambient glow behind dice */}
                <div style={{ position:'absolute', top:'35%', left:'50%', transform:'translate(-50%,-50%)', width:200, height:100, borderRadius:'50%', background:'radial-gradient(rgba(0,194,255,0.08),transparent 70%)', filter:'blur(30px)', pointerEvents:'none' }} />

                {/* Dice */}
                <div style={{ display:'flex', gap:32, marginBottom:32, position:'relative', zIndex:5 }}>
                  <Dice3D value={roll[0]} rolling={rolling} blue />
                  <Dice3D value={roll[1]} rolling={rolling} />
                </div>

                {/* CTA */}
                <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:12, position:'relative', zIndex:5 }}>
                  {myTurn ? (
                    <>
                      <motion.button
                        onClick={rollDice}
                        whileHover={{ scale:1.04, y:-2 }}
                        whileTap={{ scale:0.96 }}
                        style={{ width:300, padding:'18px 0', background:'linear-gradient(135deg,#d8b9ff,#c3f5ff)', color:'#0c1220', fontFamily:'Outfit,sans-serif', fontWeight:800, fontSize:20, letterSpacing:'0.12em', borderRadius:14, border:'none', cursor:'pointer', boxShadow:'0 8px 28px rgba(195,245,255,0.2), 0 2px 8px rgba(0,0,0,0.4)', transition:'box-shadow 0.2s' }}
                      >
                        ROLL DICE
                      </motion.button>
                      <div style={{ display:'flex', gap:10 }}>
                        {[['Buy Property', buyProp], ['End Turn', endTurn]].map(([label, fn]) => (
                          <motion.button key={label as string} onClick={fn as () => void} whileTap={{ scale:0.95 }}
                            style={{ padding:'8px 18px', borderRadius:10, background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', color:'#64748b', fontSize:11, fontWeight:600, letterSpacing:'0.1em', textTransform:'uppercase', cursor:'pointer', fontFamily:'Outfit,sans-serif', transition:'all 0.15s' }}
                            onMouseEnter={e=>(e.currentTarget.style.color='#c3f5ff', e.currentTarget.style.borderColor='rgba(195,245,255,0.2)')}
                            onMouseLeave={e=>(e.currentTarget.style.color='#64748b', e.currentTarget.style.borderColor='rgba(255,255,255,0.08)')}
                          >{label as string}</motion.button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div style={{ width:300, padding:'18px 0', background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.07)', borderRadius:14, textAlign:'center' }}>
                      <p style={{ fontSize:11, color:'#475569', textTransform:'uppercase', letterSpacing:'0.15em', margin:'0 0 4px', fontFamily:'Outfit,sans-serif' }}>Waiting for</p>
                      <p style={{ fontSize:18, fontWeight:700, color:'#94a3b8', margin:0, fontFamily:'Outfit,sans-serif' }}>{active?.username}</p>
                    </div>
                  )}
                  <p style={{ fontSize:11, color:'#334155', textTransform:'uppercase', letterSpacing:'0.15em', margin:0, fontFamily:'Outfit,sans-serif' }}>
                    Time Remaining: <span style={{ color:'#00c2ff', fontWeight:600 }}>0:42</span>
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Chat Panel */}
          <section style={{ width:240, flexShrink:0, display:'flex', flexDirection:'column', background:'rgba(12,18,32,0.6)', borderLeft:'1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ padding:'12px 16px', borderBottom:'1px solid rgba(255,255,255,0.05)' }}>
              <div style={{ display:'flex', gap:16 }}>
                {['Feed','Chat'].map((tab,i) => (
                  <button key={tab} style={{ flex:1, fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.15em', fontFamily:'Outfit,sans-serif', background:'none', border:'none', borderBottom: i===0 ? '2px solid #00c2ff' : '2px solid transparent', color: i===0 ? '#00c2ff' : '#334155', paddingBottom:8, cursor:'pointer', transition:'color 0.15s' }}>{tab}</button>
                ))}
              </div>
            </div>
            <div style={{ flex:1, padding:14, display:'flex', flexDirection:'column', gap:10, overflowY:'auto' }}>
              {gameState.players.map((p: any, i: number) => (
                <div key={p.id} style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                  <div style={{ width:6, height:6, borderRadius:'50%', background:PLAYER_COLORS[i%6], marginTop:4, flexShrink:0 }} />
                  <p style={{ fontSize:11, color:'#475569', margin:0, lineHeight:1.5 }}>
                    <span style={{ color:'#94a3b8', fontWeight:600 }}>{p.username}</span> joined the vault.
                  </p>
                </div>
              ))}
              <p style={{ fontSize:11, color:'#1e293b', textAlign:'center', fontStyle:'italic', marginTop:8 }}>Game events appear here.</p>
            </div>
            <div style={{ padding:12, borderTop:'1px solid rgba(255,255,255,0.05)' }}>
              <div style={{ position:'relative' }}>
                <input placeholder="Type a message…" style={{ width:'100%', background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.07)', borderRadius:12, padding:'10px 36px 10px 14px', fontSize:12, color:'#94a3b8', outline:'none', boxSizing:'border-box', fontFamily:'Inter,sans-serif' }} />
                <span className="material-symbols-outlined" style={{ position:'absolute', right:10, top:'50%', transform:'translateY(-50%)', fontSize:18, color:'#334155', cursor:'pointer' }}>send</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════════
  // LOBBY VIEW
  // ══════════════════════════════════════════════════════════════════════════════
  return (
    <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', padding:16, background:'linear-gradient(160deg,#1c2135 0%,#0f1424 100%)', fontFamily:'Inter,sans-serif', position:'relative', overflow:'hidden' }}>
      <div style={{ position:'absolute', top:'-20%', left:'-10%', width:'50%', height:'50%', borderRadius:'50%', background:'radial-gradient(circle,rgba(0,194,255,0.06),transparent 70%)', filter:'blur(100px)', pointerEvents:'none' }} />
      <div style={{ position:'absolute', bottom:'-20%', right:'-10%', width:'50%', height:'50%', borderRadius:'50%', background:'radial-gradient(circle,rgba(181,109,255,0.05),transparent 70%)', filter:'blur(120px)', pointerEvents:'none' }} />

      <motion.div initial={{ opacity:0, y:16 }} animate={{ opacity:1, y:0 }} transition={{ duration:0.4 }}
        style={{ width:'100%', maxWidth:380, background:'linear-gradient(145deg,#1f2d45,#17253a)', borderRadius:20, border:'1px solid rgba(255,255,255,0.07)', boxShadow:'0 20px 60px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.05)', padding:36, position:'relative', zIndex:10 }}>

        <div style={{ textAlign:'center', marginBottom:32 }}>
          <h1 style={{ fontSize:22, fontWeight:800, letterSpacing:'-0.02em', color:'#e2e8f0', fontStyle:'italic', fontFamily:'Outfit,sans-serif', margin:'0 0 8px' }}>ETHEREAL VAULT</h1>
          <div style={{ height:1, width:48, margin:'0 auto', background:'linear-gradient(90deg,transparent,#00c2ff,transparent)' }} />
        </div>

        {!inLobby ? (
          <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
            {[{label:'Callsign', ph:'Enter callsign', val:username, set:setUsername},{label:'Room Code', ph:'Optional room ID', val:roomCode, set:setRoomCode}].map(f => (
              <div key={f.label}>
                <label style={{ display:'block', fontSize:10, textTransform:'uppercase', letterSpacing:'0.15em', color:'#475569', marginBottom:8, fontFamily:'Outfit,sans-serif' }}>{f.label}</label>
                <input value={f.val} onChange={e=>f.set(e.target.value)} placeholder={f.ph}
                  style={{ width:'100%', background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:12, padding:'12px 16px', fontSize:13, color:'#e2e8f0', outline:'none', boxSizing:'border-box', fontFamily:'Inter,sans-serif', transition:'border-color 0.2s' }}
                  onFocus={e=>e.target.style.borderColor='rgba(0,194,255,0.4)'}
                  onBlur={e=>e.target.style.borderColor='rgba(255,255,255,0.08)'}
                />
              </div>
            ))}
            <div style={{ display:'flex', gap:10, marginTop:8 }}>
              <motion.button onClick={createRoom} whileHover={{ scale:1.03, y:-1 }} whileTap={{ scale:0.97 }}
                style={{ flex:1, padding:'14px 0', background:'linear-gradient(135deg,#d8b9ff,#c3f5ff)', color:'#0c1220', fontFamily:'Outfit,sans-serif', fontWeight:800, fontSize:13, letterSpacing:'0.12em', borderRadius:12, border:'none', cursor:'pointer', boxShadow:'0 6px 20px rgba(195,245,255,0.15)' }}>
                CREATE
              </motion.button>
              <motion.button onClick={joinRoom} whileTap={{ scale:0.97 }}
                style={{ flex:1, padding:'14px 0', background:'rgba(255,255,255,0.04)', color:'#94a3b8', fontFamily:'Outfit,sans-serif', fontWeight:700, fontSize:13, letterSpacing:'0.12em', borderRadius:12, border:'1px solid rgba(255,255,255,0.08)', cursor:'pointer' }}>
                JOIN
              </motion.button>
            </div>
          </div>
        ) : (
          <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
            <div style={{ textAlign:'center', padding:'20px 0', background:'rgba(255,255,255,0.03)', borderRadius:14, border:'1px solid rgba(0,194,255,0.1)' }}>
              <p style={{ fontSize:10, textTransform:'uppercase', letterSpacing:'0.2em', color:'#475569', margin:'0 0 6px', fontFamily:'Outfit,sans-serif' }}>Room Code</p>
              <p style={{ fontSize:36, fontWeight:800, letterSpacing:'0.25em', color:'#00c2ff', margin:0, fontFamily:'Outfit,sans-serif', textShadow:'0 0 20px rgba(0,194,255,0.3)' }}>{roomCode}</p>
            </div>
            <p style={{ fontSize:10, textTransform:'uppercase', letterSpacing:'0.15em', color:'#475569', margin:0, fontFamily:'Outfit,sans-serif' }}>Players ({lobbyPlayers.length})</p>
            {lobbyPlayers.map(p => (
              <div key={p.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 14px', background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.06)', borderRadius:10 }}>
                <span style={{ fontSize:13, fontWeight:600, color:'#e2e8f0', fontFamily:'Outfit,sans-serif' }}>{p.username} {p.id===socket.id&&<span style={{ fontSize:11, color:'#475569', fontWeight:400 }}>(you)</span>}</span>
                {p.id===gameState?.host&&<span style={{ fontSize:9, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.1em', color:'#00c2ff', background:'rgba(0,194,255,0.1)', border:'1px solid rgba(0,194,255,0.2)', borderRadius:99, padding:'3px 8px' }}>Host</span>}
              </div>
            ))}
            <motion.button onClick={startGame} whileHover={{ scale:1.02, y:-1 }} whileTap={{ scale:0.97 }}
              style={{ padding:'16px 0', background:'linear-gradient(135deg,#d8b9ff,#c3f5ff)', color:'#0c1220', fontFamily:'Outfit,sans-serif', fontWeight:800, fontSize:14, letterSpacing:'0.12em', borderRadius:14, border:'none', cursor:'pointer', boxShadow:'0 8px 24px rgba(195,245,255,0.15)', marginTop:4 }}>
              START GAME
            </motion.button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
