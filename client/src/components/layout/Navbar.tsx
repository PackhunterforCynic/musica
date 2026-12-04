import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Radio, Sparkles, User } from 'lucide-react';
import { useIsMobileUI } from '../../store/uiStore';
import { AuthProfileModal } from '../common/AuthProfileModal';
import { storageService } from '../../services/StorageService';

interface NavbarProps {
  onNavigate: (view: 'landing' | 'create' | 'join') => void;
  currentView: string;
}

export const Navbar: React.FC<NavbarProps> = ({ currentView }) => {
  const navigate = useNavigate();
  const isMobileUI = useIsMobileUI();
  const [showProfile, setShowProfile] = useState(false);

  const prefs = storageService.getPreferences();

  return (
    <>
      <header className="shrink-0 z-30 glass-panel border-b border-slate-800/80 pt-safe">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2">
          {/* Logo & Title */}
          <div
            onClick={() => navigate('/')}
            className="flex items-center space-x-2 cursor-pointer group shrink-0"
          >
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-purple-500/30 group-hover:scale-105 transition-transform">
              <Radio className="w-4 h-4 sm:w-5 sm:h-5 text-white animate-pulse" />
            </div>
            <div>
              <span className="text-base sm:text-xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-200 to-purple-400">
                Musica
              </span>
              {!isMobileUI && (
                <span className="hidden sm:inline-block ml-2 px-2 py-0.5 text-[10px] font-semibold tracking-wider uppercase rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  Studio 2.0
                </span>
              )}
            </div>
          </div>

          {/* Navigation & Utilities */}
          <div className="flex items-center space-x-1.5 sm:space-x-2.5 shrink-0">
            <button
              onClick={() => navigate('/dashboard')}
              className="px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-violet-600/15 hover:bg-violet-600/25 text-violet-300 border border-violet-500/30 transition-all"
            >
              Dashboard
            </button>

            {!isMobileUI && currentView !== 'create' && (
              <button
                onClick={() => navigate('/create')}
                className="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/60 transition-all shadow-sm"
              >
                Create Room
              </button>
            )}

            {currentView !== 'join' && (
              <button
                onClick={() => navigate('/join')}
                className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-lg glow-btn text-white transition-all shadow-md flex items-center space-x-1"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Join</span>
              </button>
            )}

            <button
              onClick={() => setShowProfile(true)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#151C2E] hover:bg-slate-800 border border-white/12 flex items-center justify-center text-xs font-bold text-violet-300 transition-colors shrink-0"
              title="Profile & Account"
            >
              {prefs.displayName ? prefs.displayName.slice(0, 2).toUpperCase() : <User className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <AuthProfileModal isOpen={showProfile} onClose={() => setShowProfile(false)} />
    </>
  );
};
