import React, { useState, useEffect } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import { Lock, Loader2, Eye, EyeOff, Users, Radio, Shield } from 'lucide-react';
import { formatRoomIdInput, validateRoomId } from '../utils/formatters';
import { storageService } from '../services/StorageService';
import { notificationService } from '../services/NotificationService';
import { API_BASE_URL } from '../config/api';

interface JoinRoomPageProps {
  onBack: () => void;
  onRoomJoined: (roomId: string, userName: string, password?: string) => void;
}

interface RoomPreview {
  roomId: string;
  roomName: string;
  hostName: string;
  roomType: string;
  participants: number;
  maxParticipants: number;
  locked: boolean;
  hasPassword?: boolean;
}

export const JoinRoomPage: React.FC<JoinRoomPageProps> = ({ onBack, onRoomJoined }) => {
  const [searchParams] = useSearchParams();
  const { roomId: paramRoom } = useParams<{ roomId?: string }>();
  const queryRoom = paramRoom || searchParams.get('room');
  const prefs = storageService.getPreferences();

  const [roomId, setRoomId] = useState(
    queryRoom ? formatRoomIdInput(queryRoom) : prefs.lastJoinedRoomId || ''
  );
  const [displayName, setDisplayName] = useState(prefs.displayName || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [roomPreview, setRoomPreview] = useState<RoomPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!validateRoomId(roomId)) {
      setRoomPreview(null);
      setPreviewError(null);
      return;
    }

    const controller = new AbortController();
    fetch(`${API_BASE_URL}/rooms/${roomId}`, { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        if (data && data.roomId) {
          setRoomPreview(data);
          setPreviewError(null);
          if (data.hasPassword) setRequiresPassword(true);
        } else {
          setRoomPreview(null);
          setPreviewError(data?.error || 'Room not found');
        }
      })
      .catch(() => {});

    return () => controller.abort();
  }, [roomId]);

  const handleRoomIdChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRoomId(formatRoomIdInput(e.target.value));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateRoomId(roomId)) {
      notificationService.showToast('Please enter a valid 4-character Room ID (e.g. ABX9).', 'error', 'Invalid Format');
      return;
    }
    if (!displayName.trim()) {
      notificationService.showToast('Please enter your name.', 'error', 'Validation Error');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/rooms/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          name: displayName.trim(),
          password: password.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.error && data.error.toLowerCase().includes('password')) {
          setRequiresPassword(true);
        }
        throw new Error(data.error || 'Could not join room.');
      }

      storageService.savePreferences({ displayName: displayName.trim(), lastJoinedRoomId: roomId });
      notificationService.showToast(`Connecting to ${data.roomName || 'Studio'}...`, 'info', 'Joining', 2500);
      onRoomJoined(roomId, displayName.trim(), password.trim() || undefined);
    } catch (err: any) {
      notificationService.showToast(err.message || 'Error connecting to room.', 'error', 'Join Failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-start relative bg-[#0B1020] text-slate-100">
      <div className="w-full max-w-md px-5 py-6 pb-8">
        <header className="flex items-center justify-between mb-7 relative">
          <button onClick={onBack} className="p-2 -ml-2 text-slate-300 hover:text-white" aria-label="Go back">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
          </button>
          <h2 className="text-lg font-bold text-white">Join Room</h2>
          <div className="w-8" />
        </header>

        <form id="join-room-form" onSubmit={handleSubmit} className="space-y-5">
          {/* Room ID */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">Room ID</label>
            <input
              type="text"
              required
              maxLength={4}
              placeholder="ABX9"
              value={roomId}
              onChange={handleRoomIdChange}
              className="w-full px-4 py-4 rounded-xl bg-[#101423] border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 transition-colors uppercase tracking-[0.3em] text-center text-lg font-bold font-mono"
            />
          </div>

          {/* Live Room Lookup Preview */}
          {roomPreview && (
            <div className="p-3.5 rounded-2xl bg-violet-600/10 border border-violet-500/30 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
                  {roomPreview.roomName}
                </span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300">
                  {roomPreview.roomType}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Host: {roomPreview.hostName}</span>
                <span className="flex items-center gap-1">
                  <Users className="w-3.5 h-3.5 text-cyan-400" />
                  {roomPreview.participants} / {roomPreview.maxParticipants}
                </span>
              </div>
              {roomPreview.locked && (
                <div className="text-[11px] text-amber-300 flex items-center gap-1 pt-1">
                  <Shield className="w-3.5 h-3.5" /> This room is currently locked by the host.
                </div>
              )}
            </div>
          )}

          {previewError && validateRoomId(roomId) && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
              {previewError}
            </div>
          )}

          {/* Display Name */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">Your Display Name</label>
            <input
              type="text"
              required
              placeholder="Alex"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-4 py-3.5 rounded-xl bg-[#101423] border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 transition-colors"
            />
          </div>

          {/* Password */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
              Password {requiresPassword ? '(Required)' : '(If Protected)'}
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                <Lock className="w-4 h-4 text-slate-500" />
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                required={requiresPassword}
                placeholder="Enter room password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-11 pr-11 py-3.5 rounded-xl bg-[#101423] border border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-white"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading || Boolean(roomPreview?.locked)}
            className="w-full py-4 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 font-bold text-white flex items-center justify-center space-x-2 shadow-xl shadow-violet-600/25 disabled:opacity-50 transition-all"
          >
            {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <span>Enter Studio Room</span>}
          </button>
        </form>

        <div className="mt-6 p-4 rounded-xl border border-indigo-500/20 bg-indigo-500/5 flex items-start space-x-3">
          <div className="w-5 h-5 mt-0.5 rounded-full border border-indigo-400 flex items-center justify-center text-indigo-400 text-xs shrink-0 font-bold">i</div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Ask the host for the 4-character Room ID and password (if enabled). The studio layout adapts automatically to desktop, tablet, and mobile screens.
          </p>
        </div>
      </div>
    </div>
  );
};
