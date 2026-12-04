import React, { useState, Suspense, lazy } from 'react';
import { Routes, Route, useNavigate, Navigate, useParams, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { ToastContainer } from './components/common/ToastContainer';
import { AppMotion } from './components/animation/AppMotion';

const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const CreateRoomPage = lazy(() => import('./pages/CreateRoomPage').then((m) => ({ default: m.CreateRoomPage })));
const JoinRoomPage = lazy(() => import('./pages/JoinRoomPage').then((m) => ({ default: m.JoinRoomPage })));
const RoomPage = lazy(() => import('./pages/RoomPage').then((m) => ({ default: m.RoomPage })));

interface SessionData {
  roomId: string;
  userName: string;
  password?: string;
  hostAuthToken?: string;
}

const PageLoader: React.FC = () => (
  <div className="flex-1 min-h-0 w-full bg-[#0B1020] flex flex-col items-center justify-center gap-3 text-slate-300">
    <Loader2 className="w-8 h-8 text-violet-400 animate-spin" />
    <span className="text-xs font-semibold tracking-wider uppercase text-slate-400">Loading Musica Studio...</span>
  </div>
);

const RoomRoute: React.FC<{
  activeSession: SessionData | null;
  onLeave: () => void;
  onRestoreSession: (session: SessionData) => void;
}> = ({ activeSession, onLeave, onRestoreSession }) => {
  const { roomId } = useParams<{ roomId: string }>();
  const normalizedId = roomId?.trim().toUpperCase();

  if (activeSession && activeSession.roomId.toUpperCase() === normalizedId) {
    return (
      <RoomPage
        roomId={activeSession.roomId}
        userName={activeSession.userName}
        password={activeSession.password}
        onLeave={onLeave}
      />
    );
  }

  try {
    const raw = sessionStorage.getItem(`musica_session_${normalizedId}`);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && saved.roomId && saved.userName) {
        onRestoreSession(saved);
        return (
          <RoomPage
            roomId={saved.roomId}
            userName={saved.userName}
            password={saved.password}
            onLeave={onLeave}
          />
        );
      }
    }
  } catch {}

  return <Navigate to={`/join${normalizedId ? `?room=${normalizedId}` : ''}`} replace />;
};

const PageShell: React.FC<{
  currentView: 'landing' | 'create' | 'create-couple' | 'join';
  onNavigate: (view: 'landing' | 'create' | 'join') => void;
  children: React.ReactNode;
}> = ({ currentView, onNavigate, children }) => (
  <div className="flex-1 min-h-0 flex flex-col bg-[#0B1020] text-slate-100 overflow-hidden">
    <Navbar onNavigate={onNavigate} currentView={currentView} />
    <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
      <main className="flex-1 flex flex-col">{children}</main>
      <Footer />
    </div>
  </div>
);

export default function App() {
  const navigate = useNavigate();
  const location = useLocation();
  const [activeSession, setActiveSession] = useState<SessionData | null>(() => {
    try {
      const last = sessionStorage.getItem('musica_last_session');
      if (last) return JSON.parse(last);
    } catch {}
    return null;
  });

  const handleRoomCreatedOrJoined = (roomId: string, userName: string, password?: string) => {
    const normalizedId = roomId.trim().toUpperCase();
    let existingHostToken: string | undefined;
    try {
      const existingRaw = sessionStorage.getItem(`musica_session_${normalizedId}`);
      if (existingRaw) {
        existingHostToken = JSON.parse(existingRaw)?.hostAuthToken;
      }
    } catch {}

    const session: SessionData = {
      roomId: normalizedId,
      userName: userName.trim(),
      password,
      hostAuthToken: existingHostToken,
    };
    setActiveSession(session);
    try {
      sessionStorage.setItem(`musica_session_${session.roomId}`, JSON.stringify(session));
      sessionStorage.setItem('musica_last_session', JSON.stringify(session));
    } catch {}
    navigate(`/room/${session.roomId}`);
  };

  const handleLeaveRoom = () => {
    if (activeSession) {
      try {
        sessionStorage.removeItem(`musica_session_${activeSession.roomId}`);
        sessionStorage.removeItem('musica_last_session');
      } catch {}
    }
    setActiveSession(null);
    navigate('/dashboard');
  };

  return (
    <AppMotion>
      <div className="h-dvh-safe w-full flex flex-col bg-[#0B1020] text-slate-100 overflow-hidden">
        <ToastContainer />
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <Suspense fallback={<PageLoader />}>
            <AnimatePresence mode="wait">
              <Routes location={location} key={location.pathname}>
                <Route
                  path="/"
                  element={
                    <PageShell
                      currentView="landing"
                      onNavigate={(view) => navigate(`/${view === 'landing' ? '' : view}`)}
                    >
                      <LandingPage onNavigate={(route) => navigate(route.startsWith('/') ? route : `/${route}`)} />
                    </PageShell>
                  }
                />

                <Route path="/dashboard" element={<DashboardPage />} />

                <Route
                  path="/create"
                  element={
                    <PageShell
                      currentView="create"
                      onNavigate={(view) => navigate(`/${view === 'landing' ? '' : view}`)}
                    >
                      <CreateRoomPage
                        onBack={() => navigate('/dashboard')}
                        onRoomCreated={handleRoomCreatedOrJoined}
                      />
                    </PageShell>
                  }
                />

                <Route
                  path="/create-couple"
                  element={
                    <PageShell
                      currentView="create-couple"
                      onNavigate={(view) => navigate(`/${view === 'landing' ? '' : view}`)}
                    >
                      <CreateRoomPage
                        initialRoomType="couple"
                        onBack={() => navigate('/dashboard')}
                        onRoomCreated={handleRoomCreatedOrJoined}
                      />
                    </PageShell>
                  }
                />

                <Route
                  path="/join"
                  element={
                    <PageShell
                      currentView="join"
                      onNavigate={(view) => navigate(`/${view === 'landing' ? '' : view}`)}
                    >
                      <JoinRoomPage
                        onBack={() => navigate('/dashboard')}
                        onRoomJoined={handleRoomCreatedOrJoined}
                      />
                    </PageShell>
                  }
                />

                <Route
                  path="/join/:roomId"
                  element={
                    <PageShell
                      currentView="join"
                      onNavigate={(view) => navigate(`/${view === 'landing' ? '' : view}`)}
                    >
                      <JoinRoomPage
                        onBack={() => navigate('/dashboard')}
                        onRoomJoined={handleRoomCreatedOrJoined}
                      />
                    </PageShell>
                  }
                />

                <Route
                  path="/room/:roomId"
                  element={
                    <RoomRoute
                      activeSession={activeSession}
                      onLeave={handleLeaveRoom}
                      onRestoreSession={setActiveSession}
                    />
                  }
                />

                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </AnimatePresence>
          </Suspense>
        </div>
        <MobileBottomNav />
      </div>
    </AppMotion>
  );
}
