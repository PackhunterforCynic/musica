import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Radio,
  Search,
  Bell,
  Users,
  CheckCircle,
  UserPlus,
  Share2,
  PhoneOff,
  Maximize2,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  Smile,
  MoreHorizontal,
  LayoutGrid,
  Crown,
  Sparkles,
  Home,
  Headphones,
  GraduationCap,
  Headset,
  Lock,
  Unlock,
  Plus,
  Copy,
  Music,
  Tv,
  MessageSquare,
  Sliders,
  Volume2,
  VolumeX,
  RefreshCw,
  Hand,
  X,
  Play,
  Pause,
  Square,
  PictureInPicture2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useRoomStore, useIsHost } from '../../store/roomStore';
import { useIsMobileUI } from '../../store/uiStore';
import { notificationService } from '../../services/NotificationService';
import { formatDuration } from '../../utils/formatters';
import { copyToClipboard } from '../../utils/clipboard';
import { extractYouTubeVideoId } from '../../utils/youtube';
import { SyncedYouTubePlayer } from './SyncedYouTubePlayer';
import { DeviceAudioPanel, MediaStudioTab } from './DeviceAudioPanel';
import { StudioActivityPanel, ActivityTab } from './StudioActivityPanel';
import { AudioVisualizer } from './AudioVisualizer';

interface StudioStageProps {
  studio: any;
  onLeave: () => void;
}

interface FloatingEmoji {
  id: string;
  emoji: string;
  x: number;
}

const RemoteParticipantTile: React.FC<{
  participant: any;
  cameraStream?: MediaStream | null;
  isSpeaking?: boolean;
  compact?: boolean;
  onMaximize?: () => void;
  className?: string;
}> = ({ participant, cameraStream, isSpeaking, compact = false, onMaximize, className = '' }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current) {
      if (cameraStream) {
        videoRef.current.srcObject = cameraStream;
        videoRef.current.play().catch(() => {});
      } else {
        videoRef.current.srcObject = null;
      }
    }
  }, [cameraStream]);

  const isHostOrOwner =
    participant.role === 'host' || participant.role === 'owner' || participant.role === 'co-host';

  return (
    <div
      className={`rounded-2xl lg:rounded-3xl bg-[#0D1322] border border-white/8 relative overflow-hidden flex flex-col justify-between group shadow-xl transition-all ${
        isSpeaking ? 'ring-2 ring-emerald-500/60' : ''
      } ${className}`}
    >
      {onMaximize && (
        <div className="absolute top-2.5 right-2.5 z-20 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={onMaximize}
            className="p-1.5 rounded-xl bg-black/40 hover:bg-black/70 backdrop-blur-md text-slate-300 hover:text-white"
            title="Fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-gradient-to-b from-[#13192B] to-[#0A0E1A]">
        {cameraStream ? (
          <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
        ) : (
          <div className="flex flex-col items-center space-y-2 py-4">
            <div
              className={`${
                compact ? 'w-14 h-14 text-lg' : 'w-20 h-20 text-2xl'
              } rounded-full bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center font-black text-white shadow-xl transition-all ${
                isSpeaking ? 'ring-4 ring-emerald-400 scale-105' : ''
              }`}
            >
              {participant.name.slice(0, 2).toUpperCase()}
            </div>
          </div>
        )}
      </div>

      <div className="p-2.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent absolute bottom-0 inset-x-0 z-10 flex items-center justify-between">
        <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-[#13192B]/90 backdrop-blur-md border border-white/10 text-xs font-bold text-white shadow-sm max-w-full">
          {isHostOrOwner && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
          {participant.hasMic ? (
            <Mic className="w-3 h-3 text-emerald-400 shrink-0" />
          ) : (
            <MicOff className="w-3 h-3 text-rose-400 shrink-0" />
          )}
          <span className="truncate">{participant.name}</span>
        </div>
      </div>
    </div>
  );
};

export const StudioStage: React.FC<StudioStageProps> = ({ studio, onLeave }) => {
  const navigate = useNavigate();
  const isMobileUI = useIsMobileUI();

  const room = useRoomStore((s) => s.room);
  const localParticipant = useRoomStore((s) => s.localParticipant);
  const participants = useRoomStore((s) => s.participants);
  const isHost = useIsHost();
  const screenShareState = useRoomStore((s) => s.screenShareState);
  const isSharing = screenShareState === 'Sharing';
  const sharerName = useRoomStore((s) => s.sharerName);
  const isMicMuted = useRoomStore((s) => s.isMicMuted);
  const isCameraEnabled = useRoomStore((s) => s.isCameraEnabled);
  const localCameraStream = useRoomStore((s) => s.localCameraStream);
  const remoteCameraStreams = useRoomStore((s) => s.remoteCameraStreams);
  const activeSpeakerIds = useRoomStore((s) => s.activeSpeakerIds);
  const localShareStream = useRoomStore((s) => s.localShareStream);
  const remoteMediaStream = useRoomStore((s) => s.remoteMediaStream);
  const localAudioStream = useRoomStore((s) => s.localAudioStream);
  const remoteAudioStream = useRoomStore((s) => s.remoteAudioStream);
  const audioStreamState = useRoomStore((s) => s.audioStreamState);
  const youtubeVideoId = useRoomStore((s) => s.youtubeVideoId);
  const pendingJoinRequests = useRoomStore((s) => s.pendingJoinRequests);
  const unreadChatCount = useRoomStore((s) => s.unreadChatCount);
  const connectionQuality = useRoomStore((s) => s.connectionQuality);
  const liveKitConnected = useRoomStore((s) => s.liveKitConnected);
  const masterVolume = useRoomStore((s) => s.masterVolume);
  const isRemoteAudioMuted = useRoomStore((s) => s.isRemoteAudioMuted);
  const streamTelemetry = useRoomStore((s) => s.streamTelemetry);

  const isAnyScreenSharing =
    isSharing ||
    Boolean(localShareStream && localShareStream.getVideoTracks().length > 0) ||
    Boolean(remoteMediaStream && remoteMediaStream.getVideoTracks().length > 0);
  const isAudioStreamActive = Boolean(
    audioStreamState?.isActive || localAudioStream || remoteAudioStream
  );

  const [activeTab, setActiveTab] = useState<ActivityTab>('chat');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [mediaPanelOpen, setMediaPanelOpen] = useState(false);
  const [mediaPanelTab, setMediaPanelTab] = useState<MediaStudioTab>('audio-file');
  const [showYoutubeModal, setShowYoutubeModal] = useState(false);
  const [ytInput, setYtInput] = useState('');

  const [layoutMode, setLayoutMode] = useState<'bento' | 'focus' | 'grid'>('bento');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmoji[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const localName = localParticipant?.name || 'You';
  const localId = localParticipant?.id;
  const remoteParticipants = participants.filter((p) =>
    localId ? p.id !== localId : p.name !== localName
  );
  const canBroadcastAudio = isHost || Boolean(localParticipant?.permissions?.canBroadcastAudio);
  const canShareScreen = isHost || Boolean(localParticipant?.permissions?.canShare);
  const isHandRaised = localParticipant?.handRaised || false;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const startMs = room?.createdAt ? new Date(room.createdAt).getTime() : Date.now();
    const update = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [room?.createdAt]);

  useEffect(() => {
    if (localVideoRef.current) {
      if (localCameraStream && isCameraEnabled) {
        localVideoRef.current.srcObject = localCameraStream;
        localVideoRef.current.play().catch(() => {});
      } else {
        localVideoRef.current.srcObject = null;
      }
    }
  }, [localCameraStream, isCameraEnabled]);

  useEffect(() => {
    const activeStream = localShareStream || remoteMediaStream;
    if (screenVideoRef.current) {
      if (activeStream && activeStream.getVideoTracks().length > 0) {
        screenVideoRef.current.srcObject = activeStream;
        screenVideoRef.current.play().catch(() => {});
      } else {
        screenVideoRef.current.srcObject = null;
      }
    }
  }, [localShareStream, remoteMediaStream, isSharing]);

  const handleCopyShareLink = () => {
    const url = `${window.location.origin}/join?room=${room?.roomId || ''}`;
    copyToClipboard(url, 'Room invite link copied!');
  };

  const toggleFullscreen = () => {
    const target = screenVideoRef.current || document.documentElement;
    if (!document.fullscreenElement) {
      target.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const togglePiP = async () => {
    if (!screenVideoRef.current) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await screenVideoRef.current.requestPictureInPicture();
      }
    } catch {
      notificationService.showToast('Picture-in-Picture unavailable in this browser', 'warning');
    }
  };

  const triggerReaction = (emoji: string) => {
    studio.sendReaction?.(emoji);
    const newEmoji: FloatingEmoji = {
      id: `${Date.now()}-${Math.random()}`,
      emoji,
      x: 30 + Math.random() * 40,
    };
    setFloatingEmojis((prev) => [...prev, newEmoji]);
    setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((item) => item.id !== newEmoji.id));
    }, 2300);
    setShowEmojiPicker(false);
  };

  const openMediaStudio = (tab: MediaStudioTab) => {
    setMediaPanelTab(tab);
    setMediaPanelOpen(true);
    setMobileMoreOpen(false);
  };

  const openMobileSheetTab = (tab: ActivityTab) => {
    setActiveTab(tab);
    setMobileSheetOpen(true);
    setMobileMoreOpen(false);
  };

  const handleStartYoutube = (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractYouTubeVideoId(ytInput);
    if (!id) {
      notificationService.showToast('Paste a valid YouTube link or 11-char video ID', 'warning');
      return;
    }
    studio.startYoutubeShare?.(id);
    setYtInput('');
    setShowYoutubeModal(false);
  };

  const cycleLayout = () => {
    const order: Array<'bento' | 'focus' | 'grid'> = ['bento', 'focus', 'grid'];
    const next = order[(order.indexOf(layoutMode) + 1) % order.length];
    setLayoutMode(next);
    notificationService.showToast(`Stage layout: ${next.toUpperCase()}`, 'info');
  };

  const reactionsList = ['❤️', '🔥', '👏', '🥳', '👍', '🎉', '💜'];

  const renderDeviceAudioBanner = () => {
    if (!isAudioStreamActive) return null;
    const isPublisher =
      audioStreamState?.publisherId === localParticipant?.id || Boolean(localAudioStream);
    const streamTitle =
      audioStreamState?.title ||
      (remoteAudioStream ? 'Live Room Audio Stream' : 'Live Device Audio');
    const streamSub = audioStreamState
      ? `${audioStreamState.publisherName} • ${
          audioStreamState.sourceType === 'system'
            ? 'System Audio'
            : audioStreamState.sourceType === 'mixed'
            ? 'Device Audio + Mic'
            : 'Device File'
        } (${audioStreamState.qualityMode === 'music' ? 'Hi-Fi Stereo' : 'Voice'})`
      : 'Real-time Opus stream';

    return (
      <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-r from-[#141A2E] via-[#191B36] to-[#111E33] border border-violet-500/30 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 to-cyan-500 flex items-center justify-center text-white shrink-0 shadow-md">
            <Music className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-white truncate flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="truncate">{streamTitle}</span>
            </div>
            <div className="text-[11px] text-slate-400 truncate">{streamSub}</div>
          </div>
        </div>

        <div className="flex-1 max-w-xs hidden md:block px-2">
          <AudioVisualizer
            stream={remoteAudioStream}
            useLocalStreamer={Boolean(localAudioStream)}
            isActive={audioStreamState ? audioStreamState.isPlaying : true}
            height={32}
            barCount={24}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isPublisher ? (
            <>
              {audioStreamState?.sourceType !== 'system' && (
                <button
                  onClick={() => studio.toggleDeviceAudioPlayPause?.()}
                  className="px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1"
                >
                  {audioStreamState?.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{audioStreamState?.isPlaying ? 'Pause' : 'Play'}</span>
                </button>
              )}
              <button
                onClick={() => openMediaStudio('audio-file')}
                className="px-2.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 text-xs font-semibold"
              >
                Deck
              </button>
              <button
                onClick={() => studio.stopDeviceAudioStream?.()}
                className="p-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white"
                title="Stop audio stream"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                onClick={() => studio.setRemoteAudioMuted?.(!isRemoteAudioMuted)}
                className="p-1.5 rounded-xl bg-white/8 text-slate-200"
              >
                {isRemoteAudioMuted ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={isRemoteAudioMuted ? 0 : masterVolume}
                onChange={(e) => studio.setMasterVolume?.(Number(e.target.value))}
                className="w-20 h-1.5 bg-slate-800 rounded-lg accent-cyan-400 cursor-pointer"
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderPrimaryMediaStage = () => {
    if (youtubeVideoId) {
      return (
        <div className="h-full min-h-[220px] flex flex-col">
          <SyncedYouTubePlayer
            videoId={youtubeVideoId}
            isHost={isHost}
            onSyncState={studio.syncYoutubeState}
            onStop={() => studio.stopYoutubeShare?.()}
          />
        </div>
      );
    }

    if (isAnyScreenSharing) {
      return (
        <div className="h-full min-h-[220px] rounded-2xl lg:rounded-3xl bg-[#0D1322] border-2 border-violet-500/40 relative overflow-hidden flex flex-col justify-between shadow-2xl">
          <div className="absolute top-2.5 inset-x-2.5 z-10 flex items-center justify-between gap-2">
            <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-violet-600/75 backdrop-blur-md border border-violet-400/40 text-xs font-bold text-white shadow-sm">
              <Monitor className="w-3.5 h-3.5" />
              <span className="truncate">
                {sharerName ? `${sharerName}'s Screen` : 'Sharing Screen'}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {!isHost && (
                <button
                  onClick={() => {
                    if (screenVideoRef.current && remoteMediaStream) {
                      screenVideoRef.current.srcObject = null;
                      setTimeout(() => {
                        if (screenVideoRef.current) {
                          screenVideoRef.current.srcObject = remoteMediaStream;
                          screenVideoRef.current.play().catch(() => {});
                        }
                      }, 80);
                    }
                  }}
                  className="p-1.5 rounded-xl bg-black/50 hover:bg-black/80 text-slate-200"
                  title="Refresh Stream"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                onClick={togglePiP}
                className="p-1.5 rounded-xl bg-black/50 hover:bg-black/80 text-slate-200"
                title="Picture-in-Picture"
              >
                <PictureInPicture2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={toggleFullscreen}
                className="p-1.5 rounded-xl bg-black/50 hover:bg-black/80 text-slate-200"
                title="Fullscreen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center bg-black min-h-0">
            <video
              ref={screenVideoRef}
              autoPlay
              playsInline
              muted={isHost && !remoteMediaStream}
              className="w-full h-full object-contain"
            />
          </div>
        </div>
      );
    }

    return null;
  };

  const renderParticipantGrid = (compact = false) => {
    const localCard = (
      <div
        className={`rounded-2xl lg:rounded-3xl bg-[#0D1322] border border-white/8 relative overflow-hidden flex flex-col justify-between group shadow-xl transition-all ${
          activeSpeakerIds.includes(localParticipant?.id || '') ? 'ring-2 ring-emerald-500/60' : ''
        } ${compact ? 'min-h-[150px]' : 'min-h-[180px]'}`}
      >
        <div className="flex-1 flex items-center justify-center relative overflow-hidden bg-gradient-to-b from-[#13192B] to-[#0A0E1A]">
          {isCameraEnabled ? (
            <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          ) : (
            <div className="flex flex-col items-center space-y-2 py-4">
              <div
                className={`${
                  compact ? 'w-14 h-14 text-lg' : 'w-20 h-20 text-2xl'
                } rounded-full bg-gradient-to-tr from-violet-600 via-purple-600 to-indigo-500 flex items-center justify-center font-black text-white shadow-xl ${
                  !isMicMuted ? 'ring-4 ring-emerald-400 scale-105' : ''
                }`}
              >
                {localName.slice(0, 2).toUpperCase()}
              </div>
            </div>
          )}
        </div>

        <div className="p-2.5 bg-gradient-to-t from-black/80 via-black/40 to-transparent absolute bottom-0 inset-x-0 z-10 flex items-center justify-between">
          <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-[#13192B]/90 backdrop-blur-md border border-white/10 text-xs font-bold text-white shadow-sm">
            {isMicMuted ? (
              <MicOff className="w-3 h-3 text-rose-400" />
            ) : (
              <Mic className="w-3 h-3 text-emerald-400" />
            )}
            <span>{localName} (You)</span>
            {isHost && <Crown className="w-3 h-3 text-amber-400" />}
          </div>

          {isCameraEnabled && (
            <button
              onClick={() => studio.flipCamera?.()}
              className="p-1.5 rounded-full bg-black/60 text-slate-200 hover:text-white"
              title="Flip Camera"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );

    if (remoteParticipants.length === 0) {
      return (
        <div className={`h-full grid gap-3 ${compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
          {localCard}
          <div className="rounded-2xl lg:rounded-3xl bg-[#0D1322] border border-white/8 p-5 sm:p-8 flex flex-col items-center justify-center text-center space-y-3 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-400">
              <Users className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-white">Ready to Stream</h3>
              <p className="text-xs text-slate-400 max-w-xs mt-1">
                Share room code or start streaming device audio, screen share, or YouTube Watch Party.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={handleCopyShareLink}
                className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Code: {room?.roomId}</span>
              </button>
              {canBroadcastAudio && (
                <button
                  onClick={() => openMediaStudio('audio-file')}
                  className="px-3 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 text-xs font-bold flex items-center gap-1.5"
                >
                  <Music className="w-3.5 h-3.5" />
                  <span>Stream Audio</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`h-full overflow-y-auto grid gap-3 content-start ${
          compact
            ? 'grid-cols-2'
            : layoutMode === 'focus'
            ? 'grid-cols-1 md:grid-cols-3'
            : remoteParticipants.length === 1
            ? 'grid-cols-1 md:grid-cols-2'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {localCard}
        {remoteParticipants.map((p) => (
          <RemoteParticipantTile
            key={p.id}
            participant={p}
            cameraStream={remoteCameraStreams[p.id]}
            isSpeaking={activeSpeakerIds.includes(p.id)}
            compact={compact}
            onMaximize={toggleFullscreen}
          />
        ))}
      </div>
    );
  };

  const hasHeroStage = Boolean(youtubeVideoId || isAnyScreenSharing);

  return (
    <div className="h-full w-full bg-[#080C16] text-slate-100 flex flex-col overflow-hidden font-sans select-none relative">
      {/* Floating Emoji Overlay */}
      <div className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
        <AnimatePresence>
          {floatingEmojis.map((f) => (
            <motion.div
              key={f.id}
              initial={{ opacity: 1, y: '85vh', x: `${f.x}vw`, scale: 0.8 }}
              animate={{
                opacity: [1, 1, 0],
                y: '15vh',
                scale: [0.8, 1.5, 1.2],
              }}
              transition={{ duration: 2.2, ease: 'easeOut' }}
              className="absolute text-3xl drop-shadow-lg select-none"
            >
              {f.emoji}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* ================================================================= */}
      {/* MOBILE DEVICE SCREEN UI MODE                                       */}
      {/* ================================================================= */}
      {isMobileUI ? (
        <div className="flex-1 flex flex-col min-h-0 bg-[#080C16]">
          {/* Mobile Compact Header */}
          <header className="px-3.5 py-2.5 bg-[#0B101E] border-b border-white/8 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-violet-600 to-cyan-500 flex items-center justify-center text-white shrink-0">
                <Radio className="w-4 h-4 animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="text-sm font-extrabold text-white truncate max-w-[140px]">
                    {room?.roomName || 'Musica Studio'}
                  </h1>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold uppercase">
                    LIVE
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-slate-400">
                  <button
                    onClick={() => copyToClipboard(room?.roomId || '', 'Room ID copied!')}
                    className="font-mono font-bold text-violet-300 flex items-center gap-1"
                  >
                    <span>#{room?.roomId}</span>
                    <Copy className="w-2.5 h-2.5" />
                  </button>
                  <span>•</span>
                  <span className="tabular-nums">{formatDuration(elapsedSeconds)}</span>
                  <span>•</span>
                  <span>{participants.length || 1} online</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => openMediaStudio('devices')}
                className="p-2 rounded-xl bg-[#13192B] border border-white/10 text-slate-300"
                title="Audio & Device Settings"
              >
                <Sliders className="w-4 h-4" />
              </button>

              <button
                onClick={() => {
                  studio.leaveRoom();
                  onLeave();
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-600/20 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-1"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span>Leave</span>
              </button>
            </div>
          </header>

          {/* Mobile Scrollable Stage */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 pb-3">
            {renderDeviceAudioBanner()}

            {hasHeroStage && (
              <div className="w-full aspect-video">{renderPrimaryMediaStage()}</div>
            )}

            {renderParticipantGrid(true)}
          </div>

          {/* Mobile Bottom Control Dock */}
          <div className="shrink-0 z-20 bg-[#0B101E]/95 backdrop-blur-2xl border-t border-white/10 px-3 py-2 pb-safe flex items-center justify-around">
            <button
              onClick={() => studio.toggleMicrophone?.()}
              className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl min-w-[54px] ${
                !isMicMuted ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center mb-0.5 ${
                  !isMicMuted
                    ? 'bg-emerald-500/20 border border-emerald-500/40'
                    : 'bg-[#151C2E] border border-white/10'
                }`}
              >
                {isMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </div>
              <span className="text-[10px] font-bold">{isMicMuted ? 'Unmute' : 'Mic On'}</span>
            </button>

            <button
              onClick={() => studio.toggleCamera?.()}
              className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl min-w-[54px] ${
                isCameraEnabled ? 'text-violet-300' : 'text-slate-400'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center mb-0.5 ${
                  isCameraEnabled
                    ? 'bg-violet-600/25 border border-violet-500/40'
                    : 'bg-[#151C2E] border border-white/10'
                }`}
              >
                {isCameraEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </div>
              <span className="text-[10px] font-bold">Camera</span>
            </button>

            <button
              onClick={() => openMediaStudio('audio-file')}
              className={`flex flex-col items-center justify-center py-1 px-2 rounded-xl min-w-[54px] ${
                isAnyScreenSharing || isAudioStreamActive ? 'text-cyan-300' : 'text-slate-300'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-full flex items-center justify-center mb-0.5 ${
                  isAnyScreenSharing || isAudioStreamActive
                    ? 'bg-cyan-500/25 border border-cyan-400/50'
                    : 'bg-gradient-to-tr from-violet-600 to-cyan-500 text-white'
                }`}
              >
                <Radio className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold">Stream</span>
            </button>

            <button
              onClick={() => openMobileSheetTab('chat')}
              className="relative flex flex-col items-center justify-center py-1 px-2 rounded-xl min-w-[54px] text-slate-300"
            >
              <div className="w-10 h-10 rounded-full bg-[#151C2E] border border-white/10 flex items-center justify-center mb-0.5">
                <MessageSquare className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold">Chat</span>
              {unreadChatCount > 0 && (
                <span className="absolute top-0.5 right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {unreadChatCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setMobileMoreOpen(true)}
              className="relative flex flex-col items-center justify-center py-1 px-2 rounded-xl min-w-[54px] text-slate-300"
            >
              <div className="w-10 h-10 rounded-full bg-[#151C2E] border border-white/10 flex items-center justify-center mb-0.5">
                <MoreHorizontal className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold">More</span>
              {pendingJoinRequests.length > 0 && (
                <span className="absolute top-0.5 right-2 w-2.5 h-2.5 rounded-full bg-amber-400" />
              )}
            </button>
          </div>

          {/* Mobile Activity Bottom Sheet (Chat, People, Queue, Files, Notes) */}
          {mobileSheetOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end">
              <div className="w-full h-[78vh] rounded-t-3xl bg-[#0A0F1D] border-t border-white/15 flex flex-col overflow-hidden shadow-2xl">
                <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between bg-[#0B101E]">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Room Activity
                  </span>
                  <button
                    onClick={() => setMobileSheetOpen(false)}
                    className="p-1.5 rounded-lg bg-white/5 text-slate-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <StudioActivityPanel
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  studio={studio}
                  searchQuery={searchQuery}
                  onTriggerReaction={triggerReaction}
                  onCloseMobile={() => setMobileSheetOpen(false)}
                />
              </div>
            </div>
          )}

          {/* Mobile More Actions Sheet */}
          {mobileMoreOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end">
              <div className="w-full rounded-t-3xl bg-[#101627] border-t border-white/15 p-5 pb-8 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">Studio Controls & Panels</span>
                  <button
                    onClick={() => setMobileMoreOpen(false)}
                    className="p-1.5 rounded-lg bg-white/5 text-slate-400"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Emoji Row */}
                <div className="flex items-center justify-between p-2.5 rounded-2xl bg-[#0B1020] border border-white/8">
                  {reactionsList.map((em) => (
                    <button
                      key={em}
                      onClick={() => {
                        triggerReaction(em);
                        setMobileMoreOpen(false);
                      }}
                      className="text-2xl p-1 active:scale-125 transition-transform"
                    >
                      {em}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    onClick={() => openMobileSheetTab('participants')}
                    className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                  >
                    <Users className="w-4 h-4 text-violet-400" />
                    <span>People ({participants.length})</span>
                  </button>

                  <button
                    onClick={() => openMobileSheetTab('queue')}
                    className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                  >
                    <Music className="w-4 h-4 text-cyan-400" />
                    <span>Music Queue</span>
                  </button>

                  <button
                    onClick={() => openMobileSheetTab('files')}
                    className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                  >
                    <Share2 className="w-4 h-4 text-emerald-400" />
                    <span>Files & Notes</span>
                  </button>

                  <button
                    onClick={() => openMediaStudio('screen')}
                    className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                  >
                    <Monitor className="w-4 h-4 text-cyan-400" />
                    <span>Share Screen</span>
                  </button>

                  {isHost ? (
                    <button
                      onClick={() => {
                        setShowYoutubeModal(true);
                        setMobileMoreOpen(false);
                      }}
                      className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                    >
                      <Tv className="w-4 h-4 text-rose-400" />
                      <span>YouTube Sync</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        studio.toggleRaiseHand?.(isHandRaised);
                        setMobileMoreOpen(false);
                      }}
                      className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                    >
                      <Hand className="w-4 h-4 text-amber-400" />
                      <span>{isHandRaised ? 'Lower Hand' : 'Raise Hand'}</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      handleCopyShareLink();
                      setMobileMoreOpen(false);
                    }}
                    className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                  >
                    <UserPlus className="w-4 h-4 text-violet-400" />
                    <span>Invite Link</span>
                  </button>

                  {isHost && (
                    <button
                      onClick={() => {
                        studio.toggleRoomLock?.(room?.locked || false);
                        setMobileMoreOpen(false);
                      }}
                      className="p-3 rounded-2xl bg-[#0B1020] border border-white/8 flex flex-col items-center gap-1 text-xs font-semibold text-slate-200"
                    >
                      {room?.locked ? (
                        <Lock className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Unlock className="w-4 h-4 text-slate-300" />
                      )}
                      <span>{room?.locked ? 'Unlock Room' : 'Lock Room'}</span>
                    </button>
                  )}

                  {isHost && (
                    <button
                      onClick={() => {
                        if (window.confirm('End broadcast for all participants?')) {
                          studio.endRoomBroadcast?.();
                          onLeave();
                        }
                      }}
                      className="p-3 rounded-2xl bg-rose-600/20 border border-rose-500/40 flex flex-col items-center gap-1 text-xs font-bold text-rose-300"
                    >
                      <PhoneOff className="w-4 h-4" />
                      <span>End Room</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ================================================================= */
        /* DESKTOP STUDIO UI MODE                                             */
        /* ================================================================= */
        <>
          {/* TOP GLOBAL APP HEADER */}
          <header className="h-14 px-6 bg-[#0B101E] border-b border-white/8 flex items-center justify-between gap-4 shrink-0 z-20">
            <div className="flex items-center space-x-5 min-w-0">
              <div
                className="flex items-center space-x-2.5 cursor-pointer group"
                onClick={() => navigate('/dashboard')}
              >
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-violet-600 to-cyan-500 flex items-center justify-center text-white shadow-md">
                  <Radio className="w-4 h-4 animate-pulse" />
                </div>
                <span className="text-lg font-black tracking-tight text-white group-hover:text-violet-300 transition-colors">
                  Musica
                </span>
              </div>

              <div className="relative w-64 md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search people or chat..."
                  className="w-full pl-9 pr-12 py-1.5 rounded-xl bg-[#13192B] border border-white/6 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-violet-500/50"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 bg-white/6 px-1.5 py-0.5 rounded">
                  ⌘K
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-2.5 shrink-0">
              {isHost && (
                <button
                  onClick={() => setShowYoutubeModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-red-600/15 hover:bg-red-600/25 border border-red-500/30 text-red-300 text-xs font-bold flex items-center gap-1.5"
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Watch Party</span>
                </button>
              )}

              <button
                onClick={() => openMediaStudio('audio-file')}
                className="px-3 py-1.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-violet-300 text-xs font-bold flex items-center gap-1.5"
              >
                <Music className="w-3.5 h-3.5" />
                <span>Device Audio</span>
              </button>

              <div className="relative">
                <button
                  onClick={() => setShowNotifications(!showNotifications)}
                  className="w-9 h-9 rounded-xl bg-[#13192B] hover:bg-slate-800 border border-white/8 flex items-center justify-center text-slate-300 relative"
                >
                  <Bell className="w-4 h-4" />
                  {pendingJoinRequests.length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center">
                      {pendingJoinRequests.length}
                    </span>
                  )}
                </button>

                {showNotifications && (
                  <div className="absolute right-0 top-11 w-72 rounded-2xl bg-[#13192B] border border-white/10 shadow-2xl p-3 z-50 space-y-2">
                    <div className="text-xs font-bold text-white pb-1.5 border-b border-white/8">
                      Room Notifications
                    </div>
                    {pendingJoinRequests.length > 0 ? (
                      pendingJoinRequests.map((req) => (
                        <div key={req.socketId} className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs">
                          <p className="font-semibold text-white">{req.name} requested to join</p>
                          <div className="flex space-x-2 mt-1.5">
                            <button
                              onClick={() => studio.admitUser?.(req.socketId)}
                              className="px-2 py-0.5 bg-violet-600 rounded text-[10px] text-white"
                            >
                              Admit
                            </button>
                            <button
                              onClick={() => studio.denyUser?.(req.socketId)}
                              className="px-2 py-0.5 bg-slate-800 rounded text-[10px] text-slate-300"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="p-2 text-center text-xs text-slate-400">No pending alerts.</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* 3-COLUMN WORKSPACE */}
          <div className="flex-1 flex overflow-hidden min-h-0">
            {/* LEFT SIDEBAR */}
            <aside className="w-56 bg-[#0A0F1D] border-r border-white/6 flex flex-col justify-between shrink-0 hidden xl:flex">
              <div className="p-3.5 space-y-3">
                <button
                  onClick={() => navigate('/dashboard')}
                  className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-bold bg-violet-600/20 text-violet-300 border border-violet-500/30"
                >
                  <Home className="w-4 h-4 text-violet-400" />
                  <span>Dashboard</span>
                </button>

                <button
                  onClick={() => navigate('/create')}
                  className="w-full flex items-center justify-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-black bg-gradient-to-r from-violet-600 to-cyan-500 text-white shadow-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Room</span>
                </button>

                <nav className="space-y-1 pt-1">
                  <button
                    onClick={() => navigate('/create?type=podcast')}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/4"
                  >
                    <Headphones className="w-4 h-4 text-slate-400" />
                    <span>Podcast Studio</span>
                  </button>
                  <button
                    onClick={() => navigate('/create?type=classroom')}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/4"
                  >
                    <GraduationCap className="w-4 h-4 text-slate-400" />
                    <span>Classroom</span>
                  </button>
                  <button
                    onClick={() => navigate('/create?type=remote-support')}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/4"
                  >
                    <Headset className="w-4 h-4 text-slate-400" />
                    <span>Remote Support</span>
                  </button>
                </nav>
              </div>

              {/* Real Telemetry & Profile Footer */}
              <div className="p-3.5 space-y-2.5">
                <div className="p-3 rounded-2xl bg-[#13192B] border border-white/8 space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                    <span>SFU Telemetry</span>
                    <span className={liveKitConnected ? 'text-emerald-400' : 'text-amber-400'}>
                      {liveKitConnected ? 'Connected' : 'Mesh'}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono">
                    <span>Bitrate</span>
                    <span>{streamTelemetry.bitrateMbps} Mbps</span>
                  </div>
                  <div className="flex justify-between text-slate-300 font-mono">
                    <span>FPS / Res</span>
                    <span>{streamTelemetry.fps > 0 ? `${streamTelemetry.fps}fps` : streamTelemetry.resolution}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 p-2 rounded-xl bg-white/4">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-violet-600 to-indigo-600 flex items-center justify-center text-xs font-bold text-white shrink-0">
                    {localName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{localName}</p>
                    <p className="text-[10px] text-emerald-400 font-medium capitalize">{localParticipant?.role || 'Member'}</p>
                  </div>
                </div>
              </div>
            </aside>

            {/* CENTER STAGE */}
            <main className="flex-1 flex flex-col min-w-0 relative bg-[#080C16]">
              {/* Room Sub-header */}
              <div className="h-14 px-5 border-b border-white/6 flex items-center justify-between gap-4 shrink-0 bg-[#0A0F1D]">
                <div className="flex items-center space-x-3 min-w-0">
                  <div className="min-w-0">
                    <div className="flex items-center space-x-2">
                      <h1 className="text-sm font-extrabold text-white truncate">
                        {room?.roomName || 'Active Room'}
                      </h1>
                      <CheckCircle className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-[10px] uppercase">
                        LIVE
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center space-x-3 text-xs text-slate-400 border-l border-white/8 pl-3">
                    <button
                      onClick={() => copyToClipboard(room?.roomId || '', 'Room ID copied!')}
                      className="font-mono font-bold text-violet-300 hover:text-white flex items-center gap-1"
                    >
                      <span>#{room?.roomId}</span>
                      <Copy className="w-3 h-3" />
                    </button>
                    <span className="font-mono text-slate-300">{formatDuration(elapsedSeconds)}</span>
                    <span className="flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {participants.length || 1}
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-2 shrink-0">
                  {isHost && (
                    <button
                      onClick={() => studio.toggleRoomLock?.(room?.locked || false)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                        room?.locked
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                          : 'bg-[#13192B] border-white/8 text-slate-300'
                      }`}
                    >
                      {room?.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                      <span>{room?.locked ? 'Locked' : 'Lock'}</span>
                    </button>
                  )}

                  <button
                    onClick={handleCopyShareLink}
                    className="px-3 py-1.5 rounded-xl bg-[#13192B] hover:bg-slate-800 border border-white/8 text-slate-200 text-xs font-semibold flex items-center space-x-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-slate-400" />
                    <span>Invite</span>
                  </button>

                  <button
                    onClick={() => {
                      studio.leaveRoom();
                      onLeave();
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center space-x-1.5"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>Leave</span>
                  </button>
                </div>
              </div>

              {/* Stage Viewport */}
              <div className="flex-1 p-4 lg:p-5 overflow-hidden flex flex-col gap-3 min-h-0">
                {renderDeviceAudioBanner()}

                <div className="flex-1 min-h-0 flex flex-col gap-3">
                  {hasHeroStage ? (
                    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-4 gap-3">
                      <div className="lg:col-span-3 min-h-0 h-full">{renderPrimaryMediaStage()}</div>
                      <div className="min-h-0 overflow-y-auto flex flex-col gap-3">
                        <RemoteParticipantTile
                          participant={
                            localParticipant || {
                              id: 'local',
                              name: localName,
                              hasMic: !isMicMuted,
                              role: 'audience',
                            }
                          }
                          cameraStream={isCameraEnabled ? localCameraStream : null}
                          isSpeaking={!isMicMuted}
                          compact={true}
                          className="min-h-[140px]"
                        />
                        {remoteParticipants.map((p) => (
                          <RemoteParticipantTile
                            key={p.id}
                            participant={p}
                            cameraStream={remoteCameraStreams[p.id]}
                            isSpeaking={activeSpeakerIds.includes(p.id)}
                            compact={true}
                            className="min-h-[140px]"
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    renderParticipantGrid(false)
                  )}
                </div>

                {/* Desktop Control Dock */}
                <div className="min-h-[4.5rem] py-2.5 rounded-3xl bg-[#0D1322]/95 backdrop-blur-2xl border border-white/10 px-4 xl:px-5 flex flex-wrap items-center justify-between gap-2 xl:gap-4 shadow-2xl shrink-0">
                  <div className="flex items-center space-x-3 shrink-0">
                    <div className="flex items-center space-x-1.5 text-emerald-400 text-xs font-bold">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{connectionQuality}</span>
                    </div>
                    <div className="flex items-center space-x-1 text-slate-400 text-xs">
                      <Lock className="w-3 h-3" />
                      <span>DTLS-SRTP</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 xl:gap-4 mx-auto">
                    <div className="flex flex-col items-center space-y-1">
                      <button
                        onClick={() => studio.toggleMicrophone?.()}
                        className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                          isMicMuted
                            ? 'bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        }`}
                      >
                        {isMicMuted ? <MicOff className="w-5 h-5 text-rose-400" /> : <Mic className="w-5 h-5 text-emerald-400" />}
                      </button>
                      <span className="text-[10px] font-medium text-slate-400">
                        {isMicMuted ? 'Unmute' : 'Mute'}
                      </span>
                    </div>

                    <div className="flex flex-col items-center space-y-1">
                      <button
                        onClick={() => studio.toggleCamera?.()}
                        className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                          !isCameraEnabled
                            ? 'bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10'
                            : 'bg-violet-600/25 text-violet-300 border border-violet-500/40'
                        }`}
                      >
                        {!isCameraEnabled ? <VideoOff className="w-5 h-5 text-slate-400" /> : <Video className="w-5 h-5 text-violet-400" />}
                      </button>
                      <span className="text-[10px] font-medium text-slate-400">Camera</span>
                    </div>

                    <div className="flex flex-col items-center space-y-1">
                      <button
                        disabled={!canShareScreen && !isSharing}
                        onClick={() => {
                          if (isSharing) studio.stopScreenShare?.();
                          else openMediaStudio('screen');
                        }}
                        className={`w-11 h-11 rounded-full flex items-center justify-center transition-all disabled:opacity-40 ${
                          !isSharing
                            ? 'bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10'
                            : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                        }`}
                      >
                        <Monitor className={`w-5 h-5 ${isSharing ? 'text-cyan-400' : 'text-slate-300'}`} />
                      </button>
                      <span className="text-[10px] font-medium text-slate-400">
                        {isSharing ? 'Stop Share' : 'Share'}
                      </span>
                    </div>

                    <div className="flex flex-col items-center space-y-1">
                      <button
                        onClick={() => openMediaStudio('audio-file')}
                        className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${
                          isAudioStreamActive
                            ? 'bg-violet-600/25 text-violet-300 border border-violet-500/40'
                            : 'bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10'
                        }`}
                      >
                        <Music className="w-5 h-5 text-cyan-400" />
                      </button>
                      <span className="text-[10px] font-medium text-slate-400">Audio</span>
                    </div>

                    <div className="flex flex-col items-center space-y-1 relative">
                      <button
                        onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                        className="w-11 h-11 rounded-full bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10 flex items-center justify-center"
                      >
                        <Smile className="w-5 h-5 text-amber-400" />
                      </button>
                      <span className="text-[10px] font-medium text-slate-400">React</span>

                      {showEmojiPicker && (
                        <div className="absolute bottom-14 left-1/2 -translate-x-1/2 p-2 rounded-2xl bg-[#13192B] border border-white/15 shadow-2xl flex items-center space-x-1.5 z-50">
                          {reactionsList.map((emoji) => (
                            <button
                              key={emoji}
                              onClick={() => triggerReaction(emoji)}
                              className="text-xl p-1 hover:scale-125 transition-transform"
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-center space-y-1 relative">
                      <button
                        onClick={() => setShowMoreMenu(!showMoreMenu)}
                        className="w-11 h-11 rounded-full bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10 flex items-center justify-center"
                      >
                        <MoreHorizontal className="w-5 h-5 text-slate-300" />
                      </button>
                      <span className="text-[10px] font-medium text-slate-400">More</span>

                      {showMoreMenu && (
                        <div className="absolute bottom-14 right-0 w-52 py-2 rounded-2xl bg-[#13192B] border border-white/15 shadow-2xl z-50 space-y-1">
                          {!isHost && (
                            <button
                              onClick={() => {
                                studio.toggleRaiseHand?.(isHandRaised);
                                setShowMoreMenu(false);
                              }}
                              className="w-full px-4 py-2 text-left text-xs text-slate-300 hover:text-white hover:bg-white/6 flex items-center space-x-2"
                            >
                              <Hand className="w-4 h-4 text-amber-400" />
                              <span>{isHandRaised ? 'Lower Hand' : 'Raise Hand'}</span>
                            </button>
                          )}
                          <button
                            onClick={() => {
                              openMediaStudio('devices');
                              setShowMoreMenu(false);
                            }}
                            className="w-full px-4 py-2 text-left text-xs text-slate-300 hover:text-white hover:bg-white/6 flex items-center space-x-2"
                          >
                            <Sliders className="w-4 h-4 text-cyan-400" />
                            <span>Audio & Camera Devices</span>
                          </button>
                          {isHost && (
                            <button
                              onClick={() => {
                                setShowYoutubeModal(true);
                                setShowMoreMenu(false);
                              }}
                              className="w-full px-4 py-2 text-left text-xs text-slate-300 hover:text-white hover:bg-white/6 flex items-center space-x-2"
                            >
                              <Tv className="w-4 h-4 text-rose-400" />
                              <span>YouTube Watch Party</span>
                            </button>
                          )}
                          {isHost && (
                            <button
                              onClick={() => {
                                if (window.confirm('End broadcast for everyone?')) {
                                  studio.endRoomBroadcast?.();
                                  onLeave();
                                }
                              }}
                              className="w-full px-4 py-2 text-left text-xs text-rose-300 hover:bg-rose-500/15 flex items-center space-x-2 font-bold"
                            >
                              <PhoneOff className="w-4 h-4" />
                              <span>End Room for All</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-center space-y-1">
                      <button
                        onClick={() => {
                          studio.leaveRoom();
                          onLeave();
                        }}
                        className="w-11 h-11 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg"
                      >
                        <PhoneOff className="w-5 h-5" />
                      </button>
                      <span className="text-[10px] font-bold text-rose-400">Leave</span>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      onClick={cycleLayout}
                      className="p-2.5 rounded-xl bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10"
                      title={`Layout: ${layoutMode}`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      onClick={toggleFullscreen}
                      className="p-2.5 rounded-xl bg-[#182033] hover:bg-slate-700 text-slate-300 border border-white/10"
                      title="Toggle Fullscreen"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </main>

            {/* RIGHT ACTIVITY PANEL */}
            <aside className="w-80 xl:w-96 bg-[#0A0F1D] border-l border-white/6 flex flex-col shrink-0">
              <StudioActivityPanel
                activeTab={activeTab}
                onTabChange={setActiveTab}
                studio={studio}
                searchQuery={searchQuery}
                onTriggerReaction={triggerReaction}
              />
            </aside>
          </div>
        </>
      )}

      {/* DEVICE AUDIO & SCREEN SHARE STUDIO PANEL */}
      <DeviceAudioPanel
        isOpen={mediaPanelOpen}
        initialTab={mediaPanelTab}
        onClose={() => setMediaPanelOpen(false)}
        studio={studio}
      />

      {/* YOUTUBE WATCH PARTY MODAL */}
      {showYoutubeModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#101627] border border-white/12 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tv className="w-4 h-4 text-rose-400" />
                <h3 className="text-sm font-bold text-white">Start YouTube Watch Party</h3>
              </div>
              <button onClick={() => setShowYoutubeModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleStartYoutube} className="space-y-3">
              <input
                type="text"
                placeholder="Paste YouTube URL or 11-char ID..."
                value={ytInput}
                onChange={(e) => setYtInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1020] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                autoFocus
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold"
              >
                Play Synchronized Video
              </button>
            </form>

            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-400 font-semibold">Quick Streams:</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '☕ Lofi Radio', id: 'jfKfPfyJRdk' },
                  { label: '🌆 Synthwave', id: '5qap5aO4i9A' },
                  { label: '🌊 Chill Beats', id: 'DWcJFNfaw9c' },
                ].map((pick) => (
                  <button
                    key={pick.id}
                    onClick={() => {
                      studio.startYoutubeShare?.(pick.id);
                      setShowYoutubeModal(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B1020] hover:bg-slate-800 border border-white/10 text-xs text-slate-300"
                  >
                    {pick.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
