import React, { useState } from 'react';
import { X, User, Mail, Lock, LogOut, Sparkles, Check } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { storageService } from '../../services/StorageService';
import { notificationService } from '../../services/NotificationService';
import { API_BASE_URL } from '../../config/api';

interface AuthProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuthProfileModal: React.FC<AuthProfileModalProps> = ({ isOpen, onClose }) => {
  const { user, isAuthenticated, signInWithPassword, signUp, signOut, getAccessToken } = useAuth();
  const prefs = storageService.getPreferences();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [displayName, setDisplayName] = useState(
    prefs.displayName || user?.user_metadata?.name || ''
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  if (!isOpen) return null;

  const handleSaveDisplayName = async () => {
    if (!displayName.trim()) return;
    storageService.savePreferences({ displayName: displayName.trim() });

    const token = getAccessToken();
    if (token && isAuthenticated) {
      try {
        await fetch(`${API_BASE_URL}/auth/profile`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ displayName: displayName.trim() }),
        });
      } catch {}
    }

    notificationService.showToast('Profile display name saved', 'success');
    onClose();
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setBusy(true);
    try {
      const res =
        mode === 'signin'
          ? await signInWithPassword(email.trim(), password)
          : await signUp(email.trim(), password, { name: displayName.trim() || email.split('@')[0] });
      if (res.error) {
        notificationService.showToast(res.error.message, 'error', 'Authentication');
      } else {
        if (displayName.trim()) {
          storageService.savePreferences({ displayName: displayName.trim() });
        }
        notificationService.showToast(
          mode === 'signin' ? 'Signed in to Musica account' : 'Account created! Check email if verification is enabled.',
          'success'
        );
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-[#101627] border border-white/12 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between bg-[#0B1020]">
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-violet-400" />
            <h3 className="text-sm font-bold text-white">Profile & Account</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Guest / Display Name quick setting */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              Studio Display Name
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Your name in rooms"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0B1020] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
              />
              <button
                onClick={handleSaveDisplayName}
                className="px-3.5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          </div>

          <div className="border-t border-white/8 pt-4">
            {isAuthenticated && user ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-emerald-300 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Signed in via Supabase</span>
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5">{user.email}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await signOut();
                      notificationService.showToast('Signed out', 'info');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 text-xs font-bold flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Optional Cloud Account
                  </span>
                  <button
                    type="button"
                    onClick={() => setMode(mode === 'signin' ? 'signup' : 'signin')}
                    className="text-xs font-semibold text-violet-400 hover:text-violet-300"
                  >
                    {mode === 'signin' ? 'Create account' : 'Have an account? Sign in'}
                  </button>
                </div>

                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="email"
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#0B1020] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    type="password"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#0B1020] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busy ? 'Authenticating...' : mode === 'signin' ? 'Sign In' : 'Sign Up'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
