import React, { useEffect, useRef, useState } from 'react';
import { useRoomStore } from '../../store/roomStore';
import { useIsMobileUI } from '../../store/uiStore';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  MessageSquare,
  Monitor,
  Music,
  RefreshCw,
  X,
} from 'lucide-react';
import { StudioActivityPanel, ActivityTab } from './StudioActivityPanel';
import { DeviceAudioPanel } from './DeviceAudioPanel';

interface CoupleRoomInterfaceProps {
  studio: any;
  onLeave: () => void;
}

export const CoupleRoomInterface: React.FC<CoupleRoomInterfaceProps> = ({ studio, onLeave }) => {
  const isMobileUI = useIsMobileUI();
  const room = useRoomStore((s) => s.room);
  const localParticipant = useRoomStore((s) => s.localParticipant);
  const participants = useRoomStore((s) => s.participants);
  const isMicMuted = useRoomStore((s) => s.isMicMuted);
  const isCameraEnabled = useRoomStore((s) => s.isCameraEnabled);
  const isScreenSharing = useRoomStore((s) => s.screenShareState === 'Sharing');
  const localCameraStream = useRoomStore((s) => s.localCameraStream);
  const localShareStream = useRoomStore((s) => s.localShareStream);
  const remoteCameraStreams = useRoomStore((s) => s.remoteCameraStreams);
  const remoteMediaStream = useRoomStore((s) => s.remoteMediaStream);
  const unreadChatCount = useRoomStore((s) => s.unreadChatCount);

  const [showSidebar, setShowSidebar] = useState(false);
  const [activityTab, setActivityTab] = useState<ActivityTab>('chat');
  const [mediaOpen, setMediaOpen] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  const remoteParticipant = participants.find((p) => p.id !== localParticipant?.id);
  const activeLocalStream = localCameraStream || localShareStream;
  const activeRemoteStream =
    remoteMediaStream || (remoteParticipant ? remoteCameraStreams[remoteParticipant.id] : null);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = activeLocalStream || null;
      if (activeLocalStream) localVideoRef.current.play().catch(() => {});
    }
  }, [activeLocalStream]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = activeRemoteStream || null;
      if (activeRemoteStream) remoteVideoRef.current.play().catch(() => {});
    }
  }, [activeRemoteStream]);

  return (
    <div className="h-full bg-[#080B18] flex font-sans text-slate-100 overflow-hidden relative">
      <div className="flex-1 flex flex-col relative h-full min-w-0 min-h-0">
        {/* Header */}
        <header className="shrink-0 px-4 py-3 sm:px-6 sm:py-4 flex justify-between items-center z-20 bg-[#080B18]/90 backdrop-blur-md border-b border-white/8">
          <div className="bg-black/40 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-white/10 min-w-0">
            <h2 className="text-sm sm:text-lg font-bold text-white truncate">{room?.roomName || 'Couple Lounge'}</h2>
            <div className="text-[11px] text-slate-300 opacity-85">End-to-End Encrypted • #{room?.roomId}</div>
          </div>
          <button
            onClick={() => setShowSidebar(!showSidebar)}
            className="p-3 bg-slate-900/75 hover:bg-slate-800/90 backdrop-blur-md rounded-full text-white transition-all relative border border-white/10 shrink-0"
          >
            <MessageSquare className="w-5 h-5" />
            {unreadChatCount > 0 && !showSidebar && (
              <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 bg-rose-500 rounded-full border-2 border-slate-900" />
            )}
          </button>
        </header>

        {/* Video Grid */}
        <div className="flex-1 min-h-0 bg-black relative overflow-hidden">
          {activeRemoteStream ? (
            <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-contain sm:object-cover" />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center space-y-4 p-6 text-center">
              <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-pink-600/30 to-violet-600/30 flex items-center justify-center text-3xl font-black shadow-xl border-4 border-pink-500/30">
                {remoteParticipant ? remoteParticipant.name.charAt(0).toUpperCase() : '?'}
              </div>
              <h3 className="text-lg sm:text-2xl font-semibold text-slate-200">
                {remoteParticipant ? `${remoteParticipant.name} connected` : 'Waiting for partner to join...'}
              </h3>
            </div>
          )}

          {/* Local PiP */}
          <div className="absolute bottom-3 right-3 sm:right-5 w-24 h-36 sm:w-44 sm:h-64 bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border-2 border-white/15 z-10">
            {activeLocalStream && (isCameraEnabled || isScreenSharing) ? (
              <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-slate-800/60">
                <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-violet-600/30 flex items-center justify-center text-xl font-bold">
                  {localParticipant?.name?.charAt(0).toUpperCase() || 'Y'}
                </div>
              </div>
            )}
            <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 bg-black/60 backdrop-blur-md rounded text-[10px] font-bold">
              You
            </div>
            {isCameraEnabled && (
              <button
                onClick={() => studio.flipCamera?.()}
                className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Bottom Controls */}
        <div className="shrink-0 py-3 pb-safe bg-[#080B18]/95 border-t border-white/10 flex items-center justify-center gap-3 z-20 px-4">
          <button
            onClick={() => studio.toggleMicrophone?.()}
            className={`p-3.5 sm:p-4 rounded-full shadow-lg transition-all ${
              !isMicMuted ? 'bg-slate-800/90 hover:bg-slate-700 text-emerald-400 border border-emerald-500/40' : 'bg-rose-500 text-white'
            }`}
          >
            {!isMicMuted ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>

          <button
            onClick={() => studio.toggleCamera?.()}
            className={`p-3.5 sm:p-4 rounded-full shadow-lg transition-all ${
              isCameraEnabled ? 'bg-slate-800/90 hover:bg-slate-700 text-violet-400 border border-violet-500/40' : 'bg-slate-800/80 text-slate-300 border border-white/10'
            }`}
          >
            {isCameraEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>

          <button
            onClick={() => (isScreenSharing ? studio.stopScreenShare?.() : studio.startScreenShare?.(true, false))}
            className={`p-3.5 sm:p-4 rounded-full shadow-lg transition-all ${
              isScreenSharing ? 'bg-cyan-600 text-white' : 'bg-slate-800/80 text-slate-300 border border-white/10'
            }`}
          >
            <Monitor className="w-5 h-5" />
          </button>

          <button
            onClick={() => setMediaOpen(true)}
            className="p-3.5 sm:p-4 rounded-full bg-slate-800/80 text-cyan-400 border border-white/10 shadow-lg"
            title="Stream Device Audio"
          >
            <Music className="w-5 h-5" />
          </button>

          <button
            onClick={() => {
              studio.leaveRoom();
              onLeave();
            }}
            className="p-3.5 sm:p-4 rounded-full bg-red-600 hover:bg-red-500 text-white shadow-lg transition-all"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Chat & Queue Panel */}
      {showSidebar && (
        <aside
          className={
            isMobileUI
              ? 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end'
              : 'w-80 h-full bg-[#101423] border-l border-slate-800 flex flex-col z-30 shrink-0'
          }
        >
          <div
            className={
              isMobileUI
                ? 'w-full h-[76vh] rounded-t-3xl bg-[#0A0F1D] border-t border-white/15 flex flex-col overflow-hidden'
                : 'flex-1 flex flex-col min-h-0'
            }
          >
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between bg-[#0B101E]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Room Activity</h3>
              <button onClick={() => setShowSidebar(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <StudioActivityPanel
              activeTab={activityTab}
              onTabChange={setActivityTab}
              studio={studio}
              onCloseMobile={() => setShowSidebar(false)}
            />
          </div>
        </aside>
      )}

      <DeviceAudioPanel
        isOpen={mediaOpen}
        initialTab="audio-file"
        onClose={() => setMediaOpen(false)}
        studio={studio}
      />
    </div>
  );
};
