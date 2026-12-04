import React, { useRef, useEffect, useState } from 'react';
import {
  ShieldAlert,
  Headphones,
  MousePointer2,
  StopCircle,
  Eye,
  Key,
  Mic,
  MicOff,
  LogOut,
  Eraser,
  MessageSquare,
  X,
  Monitor,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useRoomStore } from '../../store/roomStore';
import { useIsMobileUI } from '../../store/uiStore';
import { StudioActivityPanel, ActivityTab } from './StudioActivityPanel';

export interface Annotation {
  id: string;
  xRatio: number;
  yRatio: number;
  label?: string;
  technicianName?: string;
}

interface RemoteSupportStageProps {
  sessionCode: string;
  isTechnician: boolean;
  customerName: string;
  technicianName: string;
  isScreenSharing: boolean;
  hasLocalAudio?: boolean;
  screenStream?: MediaStream | null;
  annotations?: Annotation[];
  studio?: any;
  onToggleMic?: () => void;
  onToggleScreenShare: () => void;
  onStopSession: () => void;
  onSendAnnotation?: (annotation: Omit<Annotation, 'id'>) => void;
  onClearAnnotations?: () => void;
}

export const RemoteSupportStage: React.FC<RemoteSupportStageProps> = ({
  sessionCode,
  isTechnician,
  customerName,
  technicianName,
  isScreenSharing,
  hasLocalAudio = true,
  screenStream,
  annotations = [],
  studio,
  onToggleMic,
  onToggleScreenShare,
  onStopSession,
  onSendAnnotation,
  onClearAnnotations,
}) => {
  const isMobileUI = useIsMobileUI();
  const unreadChatCount = useRoomStore((s) => s.unreadChatCount);
  const [showChat, setShowChat] = useState(false);
  const [activityTab, setActivityTab] = useState<ActivityTab>('chat');

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && screenStream) {
      videoRef.current.srcObject = screenStream;
      videoRef.current.play().catch(() => {});
    } else if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [screenStream]);

  const handleStagePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isTechnician || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const xRatio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const yRatio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    onSendAnnotation?.({
      xRatio,
      yRatio,
      label: 'Focus here',
      technicianName,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isTechnician) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSendAnnotation?.({
        xRatio: 0.5,
        yRatio: 0.5,
        label: 'Focus here',
        technicianName,
      });
    }
  };

  return (
    <div className="w-full h-full flex flex-col bg-[#0B1020] text-slate-100 p-3 sm:p-4 select-none overflow-hidden pb-safe">
      {/* Consent & Security Banner */}
      <div
        role="alert"
        className="mb-3 p-2.5 sm:p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex flex-wrap items-center justify-between gap-2 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ShieldAlert className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 shrink-0" />
          <div className="text-xs sm:text-sm min-w-0">
            <span className="font-semibold text-amber-300 truncate block sm:inline">
              {isScreenSharing ? 'Live Screen Broadcast Active' : 'Remote Guidance Ready'}
            </span>
            <span className="text-slate-400 ml-2 hidden md:inline">
              Browser viewing + laser guidance only (no OS remote control).
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          {onToggleMic && (
            <Button
              variant={hasLocalAudio ? 'secondary' : 'danger'}
              size="sm"
              onClick={onToggleMic}
              leftIcon={hasLocalAudio ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            >
              {hasLocalAudio ? 'Mute' : 'Unmute'}
            </Button>
          )}

          {isTechnician && annotations.length > 0 && onClearAnnotations && (
            <Button
              variant="outline"
              size="sm"
              onClick={onClearAnnotations}
              leftIcon={<Eraser className="w-3.5 h-3.5" />}
            >
              Clear Pins
            </Button>
          )}

          {isScreenSharing && !isTechnician && (
            <Button
              variant="danger"
              size="sm"
              onClick={onToggleScreenShare}
              leftIcon={<StopCircle className="w-3.5 h-3.5" />}
            >
              Stop Sharing
            </Button>
          )}

          {studio && (
            <button
              onClick={() => setShowChat(true)}
              className="relative p-2 rounded-lg bg-[#151C2E] border border-white/10 text-slate-200"
              aria-label="Support chat"
            >
              <MessageSquare className="w-4 h-4" />
              {unreadChatCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={onStopSession}
            leftIcon={<LogOut className="w-3.5 h-3.5" />}
          >
            End
          </Button>
        </div>
      </div>

      {/* Main Support Stage */}
      <div className="flex-1 flex flex-col lg:flex-row gap-3 sm:gap-4 min-h-0 overflow-y-auto lg:overflow-hidden">
        {/* Screen Canvas */}
        <div className="flex-1 bg-[#151C2E] border border-white/8 rounded-2xl flex flex-col relative overflow-hidden shadow-2xl min-h-[240px]">
          <div className="h-10 px-3 sm:px-4 bg-[#0B1020]/70 border-b border-white/8 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Badge variant="cyan" size="sm">
                <Eye className="w-3 h-3 mr-1" />
                Screen Viewer
              </Badge>
              {isTechnician && (
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Tap/click anywhere to place laser pointer
                </span>
              )}
            </div>

            <Badge variant="neutral" size="sm">
              <Key className="w-3 h-3 mr-1 text-slate-400" />
              PIN: {sessionCode}
            </Badge>
          </div>

          <div
            ref={stageRef}
            role="application"
            tabIndex={0}
            aria-label="Remote screen canvas. Tap or click to place guidance pin."
            onPointerDown={handleStagePointer}
            onKeyDown={handleKeyDown}
            className="flex-1 flex flex-col items-center justify-center p-2 relative w-full h-full overflow-hidden cursor-crosshair focus:outline-none focus:ring-1 focus:ring-violet-500 touch-none"
          >
            {isScreenSharing && screenStream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted={!isTechnician}
                className="w-full h-full object-contain rounded-xl"
              />
            ) : (
              <div className="text-center space-y-3 max-w-md p-5">
                <div className="w-14 h-14 rounded-full bg-violet-600/20 border border-violet-500/30 mx-auto flex items-center justify-center text-violet-400">
                  {isTechnician ? <MousePointer2 className="w-7 h-7" /> : <Monitor className="w-7 h-7" />}
                </div>
                <div className="text-sm sm:text-base font-semibold text-white">
                  {isTechnician ? 'Waiting for Customer Screen' : 'Share Your Screen to Begin'}
                </div>
                <p className="text-xs sm:text-sm text-slate-400">
                  {isTechnician
                    ? `Once ${customerName} shares their screen, tap anywhere to guide them with laser annotations.`
                    : 'Select the application, tab, or screen you want assistance with.'}
                </p>
                {!isTechnician && (
                  <Button variant="primary" size="md" onClick={onToggleScreenShare}>
                    Share My Screen
                  </Button>
                )}
              </div>
            )}

            {/* Laser Pointer Annotations */}
            {annotations.map((ann) => (
              <div
                key={ann.id}
                style={{
                  position: 'absolute',
                  left: `${ann.xRatio * 100}%`,
                  top: `${ann.yRatio * 100}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="pointer-events-none z-20 flex flex-col items-center"
              >
                <div className="w-6 h-6 rounded-full bg-red-500/80 border-2 border-white shadow-lg laser-pointer flex items-center justify-center">
                  <span className="w-2 h-2 rounded-full bg-white" />
                </div>
                {ann.label && (
                  <div className="mt-1 px-2 py-0.5 rounded bg-red-600 text-[10px] text-white font-semibold shadow-md whitespace-nowrap">
                    {ann.label}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Support Sidebar */}
        <div className={`w-full lg:w-72 bg-[#151C2E] border border-white/8 rounded-2xl p-3 sm:p-4 flex flex-col gap-3 shrink-0 ${isMobileUI ? 'max-h-44 overflow-y-auto' : ''}`}>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Support Session
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
            <div className="p-2.5 rounded-xl bg-[#0B1020] border border-white/5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{customerName}</div>
                <div className="text-[10px] text-slate-400">Customer</div>
              </div>
              <Badge variant={isScreenSharing ? 'live' : 'cyan'} size="sm">
                {isScreenSharing ? 'Sharing' : 'Idle'}
              </Badge>
            </div>
            <div className="p-2.5 rounded-xl bg-[#0B1020] border border-white/5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">{technicianName}</div>
                <div className="text-[10px] text-slate-400">Technician</div>
              </div>
              <Badge variant="brand" size="sm">Live</Badge>
            </div>
          </div>

          <div className="hidden lg:block p-3 bg-[#0B1020] rounded-xl border border-white/5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
              <Headphones className="w-4 h-4 text-violet-400" />
              <span>Two-Way Voice Channel</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Encrypted audio + synchronized laser coordinates via LiveKit & Socket.IO.
            </p>
          </div>
        </div>
      </div>

      {/* Chat Sheet */}
      {showChat && studio && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end lg:items-center lg:justify-end">
          <div className="w-full lg:w-96 h-[76vh] lg:h-full rounded-t-3xl lg:rounded-none bg-[#0A0F1D] border-t lg:border-l border-white/15 flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between bg-[#0B101E]">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">Support Chat</span>
              <button onClick={() => setShowChat(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <StudioActivityPanel
              activeTab={activityTab}
              onTabChange={setActivityTab}
              studio={studio}
              onCloseMobile={() => setShowChat(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
