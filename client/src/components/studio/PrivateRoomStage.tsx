import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  User,
  Shield,
  PhoneCall,
  Monitor,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Check,
  X,
  MessageSquare,
  Music,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useRoomStore } from '../../store/roomStore';
import { useIsMobileUI } from '../../store/uiStore';
import { DeviceAudioPanel, MediaStudioTab } from './DeviceAudioPanel';
import { StudioActivityPanel, ActivityTab } from './StudioActivityPanel';
import { AudioVisualizer } from './AudioVisualizer';

interface PendingRequest {
  socketId: string;
  name: string;
  timestamp: string;
}

interface PrivateRoomStageProps {
  localParticipantName: string;
  isHost: boolean;
  hasLocalVideo: boolean;
  hasLocalAudio: boolean;
  isScreenSharing: boolean;
  localStream?: MediaStream | null;
  remoteStream?: MediaStream | null;
  pendingRequests?: PendingRequest[];
  remoteParticipants: Array<{
    identity: string;
    name: string;
    hasMic: boolean;
    hasCamera: boolean;
    isSpeaking?: boolean;
  }>;
  studio?: any;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => void;
  onEndCall: () => void;
  onAdmitUser?: (socketId: string) => void;
  onDenyUser?: (socketId: string) => void;
}

export const PrivateRoomStage: React.FC<PrivateRoomStageProps> = ({
  localParticipantName,
  isHost,
  hasLocalVideo,
  hasLocalAudio,
  isScreenSharing,
  localStream,
  remoteStream,
  pendingRequests = [],
  remoteParticipants,
  studio,
  onToggleMic,
  onToggleCamera,
  onToggleScreenShare,
  onEndCall,
  onAdmitUser,
  onDenyUser,
}) => {
  const isMobileUI = useIsMobileUI();
  const audioStreamState = useRoomStore((s) => s.audioStreamState);
  const localAudioStream = useRoomStore((s) => s.localAudioStream);
  const remoteAudioStream = useRoomStore((s) => s.remoteAudioStream);
  const unreadChatCount = useRoomStore((s) => s.unreadChatCount);

  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [showChat, setShowChat] = useState(false);
  const [activityTab, setActivityTab] = useState<ActivityTab>('chat');
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaTab, setMediaTab] = useState<MediaStudioTab>('audio-file');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const peer = remoteParticipants[0];
  const hasRemoteVideo = Boolean(remoteStream && remoteStream.getVideoTracks().length > 0);
  const hasLocalVideoStream = Boolean(localStream && localStream.getVideoTracks().length > 0);

  useEffect(() => {
    const interval = setInterval(() => {
      setCallDurationSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play().catch(() => {});
    } else if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
  }, [localStream, hasLocalVideoStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play().catch(() => {});
    } else if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
  }, [remoteStream, hasRemoteVideo]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="w-full h-full flex bg-[#0B1020] text-slate-100 select-none overflow-hidden">
      <div className="flex-1 flex flex-col p-3 sm:p-5 min-w-0 min-h-0 relative">
        {/* Top Session Bar */}
        <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-2 sm:gap-3">
            <Badge variant="brand" size="sm">
              <Shield className="w-3 h-3 mr-1" />
              1:1 Private
            </Badge>
            <div role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs sm:text-sm font-mono text-slate-300">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="tabular-nums font-semibold text-white">{formatTimer(callDurationSeconds)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={peer ? 'live' : 'amber'} size="sm">
              {peer ? peer.name : 'Waiting'}
            </Badge>

            {studio && (
              <button
                onClick={() => setShowChat((v) => !v)}
                className="relative p-2 rounded-xl bg-[#151C2E] border border-white/10 text-slate-300 hover:text-white"
                aria-label="Toggle chat drawer"
              >
                <MessageSquare className="w-4 h-4" />
                {unreadChatCount > 0 && !showChat && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center">
                    {unreadChatCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Device Audio Banner if active */}
        {(audioStreamState?.isActive || localAudioStream || remoteAudioStream) && (
          <div className="mb-3 p-2.5 rounded-2xl bg-[#151C2E] border border-violet-500/30 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {audioStreamState?.title || 'Live Call Audio'}
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                {audioStreamState?.publisherName || 'Encrypted Stream'}
              </div>
            </div>
            <div className="w-32">
              <AudioVisualizer
                stream={remoteAudioStream}
                useLocalStreamer={Boolean(localAudioStream)}
                isActive={true}
                height={26}
                barCount={18}
              />
            </div>
          </div>
        )}

        {/* Stage Grid: Mobile uses full-screen remote + PiP self view; Desktop uses 2-col */}
        {isMobileUI ? (
          <div className="flex-1 min-h-0 relative rounded-3xl bg-[#151C2E] border border-white/8 overflow-hidden shadow-2xl">
            {peer ? (
              hasRemoteVideo ? (
                <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-24 h-24 rounded-full bg-cyan-600/20 border-2 border-cyan-500/30 flex items-center justify-center mb-3">
                    <User className="w-12 h-12 text-cyan-400" />
                  </div>
                  <div className="text-lg font-bold text-white">{peer.name}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {peer.hasMic ? 'Mic active' : 'Muted'} • {peer.hasCamera ? 'Video on' : 'Camera off'}
                  </div>
                </div>
              )
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                <div className="w-16 h-16 rounded-full bg-slate-800/60 border border-dashed border-white/20 flex items-center justify-center mb-3 text-slate-400">
                  <User className="w-8 h-8 opacity-40" />
                </div>
                <div className="text-sm font-semibold text-slate-300">Waiting for Partner</div>
                <div className="text-xs text-slate-400 mt-1 max-w-xs">
                  Share this room code to begin your private 1:1 session.
                </div>
              </div>
            )}

            {/* Floating Self PiP */}
            <div className="absolute bottom-3 right-3 w-28 h-40 rounded-2xl bg-[#0B1020] border-2 border-violet-500/40 overflow-hidden shadow-2xl flex flex-col items-center justify-center">
              {hasLocalVideoStream ? (
                <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              ) : (
                <div className="text-center p-2">
                  <div className="w-10 h-10 rounded-full bg-violet-600/25 flex items-center justify-center mx-auto mb-1 text-xs font-bold text-violet-300">
                    {localParticipantName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="text-[10px] text-slate-300 truncate max-w-[90px]">You</div>
                </div>
              )}
              {hasLocalVideo && studio?.flipCamera && (
                <button
                  onClick={() => studio.flipCamera()}
                  className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 items-center min-h-0">
            <motion.div
              layout
              className="w-full h-full rounded-2xl bg-[#151C2E] border border-white/8 flex flex-col relative overflow-hidden shadow-xl"
            >
              <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
                <Badge variant="brand" size="sm">You ({localParticipantName})</Badge>
                {isHost && <Badge variant="neutral" size="sm">Host</Badge>}
              </div>
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center relative w-full h-full">
                {hasLocalVideoStream ? (
                  <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover rounded-xl" />
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="w-24 h-24 rounded-full bg-violet-600/20 border-2 border-violet-500/30 flex items-center justify-center shadow-lg mb-3">
                      <User className="w-12 h-12 text-violet-400" />
                    </div>
                    <div className="text-base font-semibold text-white">{localParticipantName}</div>
                    <div className="text-sm text-slate-400 mt-1 flex items-center gap-2">
                      <span>{hasLocalAudio ? 'Mic active' : 'Muted'}</span>
                      <span>•</span>
                      <span>{hasLocalVideo ? 'Video active' : 'Camera off'}</span>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>

            <motion.div
              layout
              className={`w-full h-full rounded-2xl bg-[#151C2E] border flex flex-col relative overflow-hidden shadow-xl transition-all ${
                peer?.isSpeaking ? 'border-emerald-500/60 speaker-halo' : 'border-white/8'
              }`}
            >
              {peer ? (
                <>
                  <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
                    <Badge variant="cyan" size="sm">{peer.name}</Badge>
                    {peer.isSpeaking && <Badge variant="live" size="sm" pulse>Speaking</Badge>}
                  </div>
                  <div className="flex-1 flex flex-col items-center justify-center p-6 text-center relative w-full h-full">
                    {hasRemoteVideo ? (
                      <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover rounded-xl" />
                    ) : (
                      <div className="flex flex-col items-center">
                        <div className="w-24 h-24 rounded-full bg-cyan-600/20 border-2 border-cyan-500/30 flex items-center justify-center shadow-lg mb-3">
                          <User className="w-12 h-12 text-cyan-400" />
                        </div>
                        <div className="text-base font-semibold text-white">{peer.name}</div>
                        <div className="text-sm text-slate-400 mt-1 flex items-center gap-2">
                          <span>{peer.hasMic ? 'Mic on' : 'Muted'}</span>
                          <span>•</span>
                          <span>{peer.hasCamera ? 'Video on' : 'Camera off'}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
                  <div className="w-16 h-16 rounded-full bg-slate-800/60 border border-dashed border-white/20 flex items-center justify-center mb-3 text-slate-400">
                    <User className="w-8 h-8 opacity-40" />
                  </div>
                  <div className="text-sm font-semibold text-slate-300">Invite a partner to start</div>
                  <div className="text-xs text-slate-400 mt-1 max-w-xs">
                    Share this room link to begin your private encrypted session.
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}

        {/* Dock Controls */}
        <div className="mt-3 pt-2 pb-safe flex flex-wrap items-center justify-center gap-2 sm:gap-3 shrink-0">
          <Button
            variant={hasLocalAudio ? 'secondary' : 'danger'}
            size={isMobileUI ? 'sm' : 'md'}
            onClick={onToggleMic}
            leftIcon={hasLocalAudio ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          >
            {hasLocalAudio ? 'Mute' : 'Unmute'}
          </Button>

          <Button
            variant={hasLocalVideo ? 'secondary' : 'outline'}
            size={isMobileUI ? 'sm' : 'md'}
            onClick={onToggleCamera}
            leftIcon={hasLocalVideo ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
          >
            {isMobileUI ? 'Cam' : hasLocalVideo ? 'Stop Video' : 'Start Video'}
          </Button>

          <Button
            variant={isScreenSharing ? 'primary' : 'secondary'}
            size={isMobileUI ? 'sm' : 'md'}
            onClick={onToggleScreenShare}
            leftIcon={<Monitor className="w-4 h-4" />}
          >
            {isMobileUI ? 'Share' : isScreenSharing ? 'Stop Screen' : 'Share Screen'}
          </Button>

          {studio && (
            <Button
              variant="secondary"
              size={isMobileUI ? 'sm' : 'md'}
              onClick={() => {
                setMediaTab('audio-file');
                setMediaOpen(true);
              }}
              leftIcon={<Music className="w-4 h-4 text-cyan-400" />}
            >
              {isMobileUI ? 'Audio' : 'Device Audio'}
            </Button>
          )}

          <Button
            variant="danger"
            size={isMobileUI ? 'sm' : 'md'}
            onClick={onEndCall}
            leftIcon={<PhoneCall className="w-4 h-4 rotate-[135deg]" />}
          >
            End
          </Button>
        </div>
      </div>

      {/* Chat & Activity Panel */}
      {showChat && studio && (
        <aside
          className={
            isMobileUI
              ? 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end'
              : 'w-80 border-l border-white/8 bg-[#0A0F1D] flex flex-col shrink-0'
          }
        >
          <div
            className={
              isMobileUI
                ? 'w-full h-[76vh] rounded-t-3xl bg-[#0A0F1D] border-t border-white/15 flex flex-col overflow-hidden'
                : 'flex-1 flex flex-col min-h-0'
            }
          >
            <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between bg-[#0B101E]">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-300">Private Chat</span>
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
        </aside>
      )}

      {studio && (
        <DeviceAudioPanel
          isOpen={mediaOpen}
          initialTab={mediaTab}
          onClose={() => setMediaOpen(false)}
          studio={studio}
        />
      )}
    </div>
  );
};
