import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  Users,
  Mic2,
  GraduationCap,
  Headset,
  Plus,
  ArrowRight,
  Radio,
  TrendingUp,
  Shield,
  Menu,
  X,
  Lock,
  Trash2,
  LogIn,
  RefreshCw,
  User,
} from 'lucide-react';
import { Sidebar } from '../components/layout/Sidebar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { PageTransition } from '../components/animation/PageTransition';
import { containerStaggerVariants, cardItemVariants } from '../components/animation/motionVariants';
import { API_BASE_URL } from '../config/api';
import { useIsMobileUI } from '../store/uiStore';
import { formatRoomIdInput, validateRoomId } from '../utils/formatters';
import { notificationService } from '../services/NotificationService';
import { AuthProfileModal } from '../components/common/AuthProfileModal';

interface PublicRoomSummary {
  roomId: string;
  roomName: string;
  hostName: string;
  roomType: string;
  participantsCount: number;
  maxParticipants: number;
  locked: boolean;
  hasPassword: boolean;
  screenShareState: string;
}

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const isMobileUI = useIsMobileUI();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [quickRoomId, setQuickRoomId] = useState('');
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [clearingRooms, setClearingRooms] = useState(false);

  const [stats, setStats] = useState({
    activeRoomsCount: 0,
    totalRoomsCreated: 0,
    totalParticipantsJoined: 0,
  });

  const loadDashboardData = async () => {
    setLoadingRooms(true);
    try {
      const [statsRes, roomsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/stats`).then((r) => r.json()).catch(() => null),
        fetch(`${API_BASE_URL}/rooms`).then((r) => r.json()).catch(() => null),
      ]);
      const resolvedStats = statsRes?.stats || statsRes?.statistics;
      if (statsRes?.success && resolvedStats) {
        setStats(resolvedStats);
      }
      if (roomsRes?.success && Array.isArray(roomsRes.rooms)) {
        setPublicRooms(roomsRes.rooms);
      }
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const handleClearAllRooms = async () => {
    setClearingRooms(true);
    try {
      const res = await fetch(`${API_BASE_URL}/rooms`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setPublicRooms([]);
        notificationService.showToast(
          data.clearedCount > 0
            ? `Cleared ${data.clearedCount} active room(s).`
            : 'All rooms cleared.',
          'success'
        );
        await loadDashboardData();
      } else {
        notificationService.showToast(data?.error || 'Failed to clear rooms', 'error');
      }
    } catch {
      notificationService.showToast('Failed to reach server to clear rooms', 'error');
    } finally {
      setClearingRooms(false);
    }
  };

  const handleQuickJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickRoomId.trim().toUpperCase();
    if (!validateRoomId(clean)) {
      notificationService.showToast('Enter a valid 4-character Room ID (e.g. ABX9)', 'error');
      return;
    }
    navigate(`/join?room=${clean}`);
  };

  const experiences = [
    {
      id: 'studio',
      title: 'Media & Audio Studio',
      tagline: 'Device Audio, Screen Share & Watch Party',
      description: 'Stream device audio files, system/tab audio, 1080p60 screen share, YouTube watch party, collaborative queue, notes & files.',
      icon: Radio,
      badge: 'Full Studio',
      accentColor: 'from-indigo-600 to-cyan-500',
      borderColor: 'hover:border-cyan-500/50',
      actionPath: '/create?type=studio',
    },
    {
      id: 'podcast',
      title: 'Podcast Studio',
      tagline: 'Multi-Speaker Broadcasting',
      description: 'Host, co-host, and speaker stages with raise-hand promotion queue, live recording, device audio mix, and audience chat.',
      icon: Mic2,
      badge: 'Multi-Speaker',
      accentColor: 'from-fuchsia-600 to-pink-600',
      borderColor: 'hover:border-fuchsia-500/50',
      actionPath: '/create?type=podcast',
    },
    {
      id: 'private',
      title: 'Private 1:1 Call',
      tagline: 'Encrypted 1-to-1 Audio, Video & Screen',
      description: 'Ultra-low latency private room for confidential calls, camera switching, device audio, and screen sharing.',
      icon: Users,
      badge: 'Max 2 Peers',
      accentColor: 'from-violet-600 to-indigo-600',
      borderColor: 'hover:border-violet-500/50',
      actionPath: '/create?type=private',
    },
    {
      id: 'classroom',
      title: 'Interactive Classroom',
      tagline: 'Live Whiteboard, Notes & Polls',
      description: 'Teacher presentation stage, synced collaborative whiteboard, live lecture notes, student polls, and hand-raising.',
      icon: GraduationCap,
      badge: 'Education',
      accentColor: 'from-cyan-600 to-blue-600',
      borderColor: 'hover:border-cyan-500/50',
      actionPath: '/create?type=classroom',
    },
    {
      id: 'remote-support',
      title: 'Remote Support',
      tagline: 'AnyViewer-Style Web Assistance',
      description: 'Live browser screen sharing, two-way voice channel, interactive laser pointer guidance pins, and instant stop controls.',
      icon: Headset,
      badge: 'Assistance',
      accentColor: 'from-amber-600 to-orange-600',
      borderColor: 'hover:border-amber-500/50',
      actionPath: '/create?type=remote-support',
    },
  ];

  return (
    <PageTransition routeKey="dashboard" className="w-full flex-1 min-h-0 flex bg-[#0B1020] text-slate-100 relative overflow-hidden">
      {/* Desktop Sidebar */}
      {!isMobileUI && <Sidebar />}

      {/* Mobile Slide-Over Drawer */}
      {isMobileUI && mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex">
          <div className="relative h-full flex">
            <Sidebar onCloseMobile={() => setMobileMenuOpen(false)} />
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-2 rounded-xl bg-slate-800/80 text-slate-300"
              aria-label="Close navigation drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Top Header */}
        <header className="px-4 sm:px-6 lg:px-10 border-b border-white/8 shrink-0 bg-[#0B1020] z-20 pt-safe">
          <div className="h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {isMobileUI && (
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="p-2 -ml-1 rounded-xl bg-[#151C2E] border border-white/10 text-slate-200"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
            )}
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-white tracking-tight truncate">
                Studio Dashboard
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Device audio streaming, screen sharing & live rooms
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowProfileModal(true)}
              className="p-2 rounded-xl bg-[#151C2E] hover:bg-[#1F293D] border border-white/10 text-slate-300"
              title="Account & Profile"
            >
              <User className="w-4 h-4" />
            </button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => navigate('/create')}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              <span className="hidden sm:inline">Create Room</span>
              <span className="sm:hidden">New</span>
            </Button>
          </div>
          </div>
        </header>

        {/* Dashboard Body */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="p-4 sm:p-6 lg:p-10 space-y-6 sm:space-y-8 max-w-7xl w-full mx-auto pb-8">
          {/* Quick Join Bar */}
          <form
            onSubmit={handleQuickJoin}
            className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-[#151C2E] to-[#131A2D] border border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-lg"
          >
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <LogIn className="w-4 h-4 text-cyan-400" />
                <span>Jump Into a Live Room</span>
              </h2>
              <p className="text-xs text-slate-400">Enter a 4-character Room ID to listen or watch immediately.</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                maxLength={4}
                placeholder="CODE (ABX9)"
                value={quickRoomId}
                onChange={(e) => setQuickRoomId(formatRoomIdInput(e.target.value))}
                className="flex-1 sm:w-36 px-3.5 py-2.5 rounded-xl bg-[#0B1020] border border-white/10 text-white font-mono text-sm tracking-widest text-center uppercase focus:outline-none focus:border-violet-500"
              />
              <Button type="submit" variant="primary" size="md">
                Join Room
              </Button>
            </div>
          </form>

          {/* Metrics Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div className="p-4 rounded-xl bg-[#151C2E] border border-white/8">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                <span>Active Live Rooms</span>
                <Radio className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl font-bold text-white tabular-nums">{stats.activeRoomsCount}</div>
            </div>

            <div className="p-4 rounded-xl bg-[#151C2E] border border-white/8">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                <span>Total Rooms Hosted</span>
                <TrendingUp className="w-4 h-4 text-violet-400" />
              </div>
              <div className="text-2xl font-bold text-white tabular-nums">{stats.totalRoomsCreated}</div>
            </div>

            <div className="p-4 rounded-xl bg-[#151C2E] border border-white/8">
              <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                <span>Media Transport</span>
                <Shield className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="text-sm font-semibold text-white mt-1">LiveKit SFU + P2P Mesh</div>
            </div>
          </div>

          {/* Live Public Rooms Directory */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Active Public Rooms</h2>
                <p className="text-xs text-slate-400">Tap any live broadcast to join immediately</p>
              </div>
              <div className="flex items-center gap-2">
                {(publicRooms.length > 0 || stats.activeRoomsCount > 0) && (
                  <button
                    onClick={handleClearAllRooms}
                    disabled={clearingRooms}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{clearingRooms ? 'Clearing...' : 'Clear All'}</span>
                  </button>
                )}
                <button
                  onClick={loadDashboardData}
                  className="px-3 py-1.5 rounded-xl bg-[#151C2E] hover:bg-[#1F293D] border border-white/10 text-xs font-semibold text-slate-300 flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {publicRooms.length === 0 ? (
              <div className="p-5 rounded-2xl bg-[#151C2E]/60 border border-dashed border-white/10 text-center text-xs text-slate-400">
                No active public rooms right now. Launch any studio experience below to start streaming!
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {publicRooms.map((r) => (
                  <div
                    key={r.roomId}
                    onClick={() => navigate(`/join?room=${r.roomId}`)}
                    className="p-4 rounded-2xl bg-[#151C2E] border border-white/10 hover:border-violet-500/40 cursor-pointer transition-all flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-violet-600/20 text-violet-300 border border-violet-500/30">
                            {r.roomId}
                          </span>
                          <Badge variant="live" size="sm">
                            {r.roomType}
                          </Badge>
                        </div>
                        <h3 className="text-sm font-bold text-white truncate mt-2">{r.roomName}</h3>
                        <p className="text-xs text-slate-400 truncate">Host: {r.hostName}</p>
                      </div>
                      {r.hasPassword && <Lock className="w-4 h-4 text-amber-400 shrink-0" />}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/6 text-xs text-slate-300">
                      <span>
                        {r.participantsCount} / {r.maxParticipants} active
                      </span>
                      <span className="text-violet-300 font-bold flex items-center gap-1">
                        Join <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Experiences Section */}
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Launch a Real-Time Experience
              </h2>
              <p className="text-xs text-slate-400">
                Select a tailored studio environment powered by LiveKit SFU media transport.
              </p>
            </div>

            <motion.div
              variants={containerStaggerVariants}
              initial="hidden"
              animate="visible"
              className={`grid grid-cols-1 ${isMobileUI ? '' : 'md:grid-cols-2 lg:grid-cols-3'} gap-4`}
            >
              {experiences.map((exp) => {
                const Icon = exp.icon;
                return (
                  <motion.div
                    key={exp.id}
                    variants={cardItemVariants}
                    onClick={() => navigate(exp.actionPath)}
                    className={`p-5 rounded-2xl bg-[#151C2E] border border-white/8 ${exp.borderColor} transition-all duration-200 cursor-pointer group flex flex-col justify-between shadow-lg relative overflow-hidden`}
                  >
                    <div>
                      <div className="flex items-start justify-between mb-3.5">
                        <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${exp.accentColor} flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <Badge variant="neutral" size="sm">
                          {exp.badge}
                        </Badge>
                      </div>

                      <h3 className="text-base font-bold text-white tracking-tight group-hover:text-violet-300 transition-colors">
                        {exp.title}
                      </h3>
                      <div className="text-xs font-medium text-slate-400 mb-2">
                        {exp.tagline}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {exp.description}
                      </p>
                    </div>

                    <div className="mt-5 pt-3 border-t border-white/5 flex items-center justify-between text-xs font-semibold text-slate-300 group-hover:text-white">
                      <span>Launch {exp.title}</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          </section>
        </div>
        </div>
      </main>

      <AuthProfileModal isOpen={showProfileModal} onClose={() => setShowProfileModal(false)} />
    </PageTransition>
  );
};
