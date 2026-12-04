import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  Hand,
  Radio,
  Disc3,
  CheckCircle,
  Users,
  LogOut,
  Music,
  MessageSquare,
  UserMinus,
  Video,
  VideoOff,
  Monitor,
  X,
  Copy,
} from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { useRoomStore, useIsHost } from '../../store/roomStore';
import { useIsMobileUI } from '../../store/uiStore';
import { AudioVisualizer } from './AudioVisualizer';
import { DeviceAudioPanel, MediaStudioTab } from './DeviceAudioPanel';
import { StudioActivityPanel, ActivityTab } from './StudioActivityPanel';
import { notificationService } from '../../services/NotificationService';
import { copyToClipboard } from '../../utils/clipboard';

interface PodcastRoomStageProps {
  studio: any;
  onLeave: () => void;
}

export const PodcastRoomStage: React.FC<PodcastRoomStageProps> = ({ studio, onLeave }) => {
  const isMobileUI = useIsMobileUI();

  const room = useRoomStore((s) => s.room);
  const localParticipant = useRoomStore((s) => s.localParticipant);
  const participants = useRoomStore((s) => s.participants);
  const isHost = useIsHost();
  const isMicMuted = useRoomStore((s) => s.isMicMuted);
  const isCameraEnabled = useRoomStore((s) => s.isCameraEnabled);
  const isRecording = useRoomStore((s) => s.isRecording);
  const activeSpeakerIds = useRoomStore((s) => s.activeSpeakerIds);
  const localAudioStream = useRoomStore((s) => s.localAudioStream);
  const remoteAudioStream = useRoomStore((s) => s.remoteAudioStream);
  const audioStreamState = useRoomStore((s) => s.audioStreamState);
  const unreadChatCount = useRoomStore((s) => s.unreadChatCount);

  const [showSidebar, setShowSidebar] = useState(!isMobileUI);
  const [activityTab, setActivityTab] = useState<ActivityTab>('chat');
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaTab, setMediaTab] = useState<MediaStudioTab>('audio-file');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setShowSidebar(!isMobileUI);
  }, [isMobileUI]);

  const speakers = participants.filter((p) =>
    ['host', 'owner', 'co-host', 'co_host', 'speaker', 'dj'].includes(p.role)
  );
  const listeners = participants.filter(
    (p) => !['host', 'owner', 'co-host', 'co_host', 'speaker', 'dj'].includes(p.role)
  );

  const canSpeak =
    isHost ||
    ['co-host', 'co_host', 'speaker', 'dj'].includes(localParticipant?.role || '');
  const handRaised = localParticipant?.handRaised || false;

  const toggleEpisodeRecording = () => {
    const next = !isRecording;
    studio.setPodcastRecording?.(next);

    if (next) {
      const streamToRecord = localAudioStream || remoteAudioStream;
      if (streamToRecord && typeof MediaRecorder !== 'undefined') {
        try {
          recordedChunksRef.current = [];
          const mr = new MediaRecorder(streamToRecord);
          mr.ondataavailable = (ev) => {
            if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
          };
          mr.onstop = () => {
            if (recordedChunksRef.current.length > 0) {
              const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `musica-podcast-${room?.roomId || 'session'}.webm`;
              a.click();
              URL.revokeObjectURL(url);
              notificationService.showToast('Podcast audio recording downloaded!', 'success');
            }
          };
          mr.start(1000);
          recorderRef.current = mr;
        } catch {}
      }
    } else if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
      recorderRef.current = null;
    }
  };

  return (
    <div
      role="region"
      aria-label="Podcast Studio Stage"
      className="h-full w-full flex flex-col lg:flex-row bg-[#0B1020] text-slate-100 select-none overflow-hidden"
    >
      {/* Main Podcast Stage */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 p-3 sm:p-5 overflow-hidden">
        {/* Studio Header */}
        <div className="flex items-center justify-between gap-2 mb-4 pb-3 border-b border-white/8 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Badge variant="brand" size="md">
              <Radio className="w-3.5 h-3.5 mr-1 text-violet-400" />
              <span className="truncate">{room?.roomName || 'Podcast Studio'}</span>
            </Badge>
            <button
              onClick={() => copyToClipboard(room?.roomId || '', 'Room ID copied!')}
              className="px-2 py-1 rounded-lg bg-[#151C2E] border border-white/10 text-[11px] font-mono text-violet-300 flex items-center gap-1 shrink-0"
            >
              <span>#{room?.roomId}</span>
              <Copy className="w-2.5 h-2.5" />
            </button>
            {isRecording && (
              <Badge variant="live" size="sm" pulse>
                <Disc3 className="w-3 h-3 mr-1 animate-spin" />
                REC
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isHost && (
              <Button
                variant={isRecording ? 'danger' : 'secondary'}
                size="sm"
                onClick={toggleEpisodeRecording}
                leftIcon={<Disc3 className={`w-3.5 h-3.5 ${isRecording ? 'animate-spin' : ''}`} />}
              >
                <span className="hidden sm:inline">{isRecording ? 'Stop Rec' : 'Record'}</span>
              </Button>
            )}

            <Badge variant="neutral" size="sm">
              <Users className="w-3 h-3 mr-1" />
              {participants.length || 1}
            </Badge>

            {isMobileUI && (
              <button
                onClick={() => setShowSidebar(true)}
                className="relative p-2 rounded-xl bg-[#151C2E] border border-white/10 text-slate-200"
              >
                <MessageSquare className="w-4 h-4" />
                {unreadChatCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-[9px] font-bold text-white flex items-center justify-center">
                    {unreadChatCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Stage Content */}
        <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Live Audio / Intro Music Visualizer Banner */}
        {(audioStreamState?.isActive || localAudioStream || remoteAudioStream) && (
          <div className="mb-4 p-3.5 rounded-2xl bg-gradient-to-r from-[#151C2E] to-[#1A1736] border border-fuchsia-500/30 flex items-center justify-between gap-4 shrink-0">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {audioStreamState?.title || 'Live Podcast Audio Feed'}
              </div>
              <div className="text-[11px] text-slate-400">
                {audioStreamState ? `${audioStreamState.publisherName} • Device Audio` : 'Active SFU Stereo Stream'}
              </div>
            </div>
            <div className="w-36 sm:w-56">
              <AudioVisualizer
                stream={remoteAudioStream}
                useLocalStreamer={Boolean(localAudioStream)}
                isActive={true}
                height={34}
                barCount={20}
              />
            </div>
          </div>
        )}

        {/* Stage Speakers */}
        <div className="mb-5">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold tracking-wider uppercase text-slate-400">
              Stage Speakers ({speakers.length})
            </span>
            {canSpeak && (
              <button
                onClick={() => {
                  setMediaTab('audio-file');
                  setMediaOpen(true);
                }}
                className="px-3 py-1 rounded-xl bg-fuchsia-600/20 hover:bg-fuchsia-600/30 border border-fuchsia-500/30 text-fuchsia-300 text-xs font-bold flex items-center gap-1.5"
              >
                <Music className="w-3.5 h-3.5" />
                <span>Stream Audio / Music</span>
              </button>
            )}
          </div>

          <motion.div layout className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            <AnimatePresence>
              {speakers.map((speaker) => {
                const isSpeaking =
                  activeSpeakerIds.includes(speaker.id) || speaker.presence === 'Speaking';
                const isSelf = speaker.id === localParticipant?.id;

                return (
                  <motion.div
                    key={speaker.id}
                    layout
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className={`p-4 rounded-2xl bg-[#151C2E] border flex flex-col items-center justify-center relative shadow-lg ${
                      isSpeaking ? 'border-emerald-500/80 speaker-halo' : 'border-white/8'
                    }`}
                  >
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-tr from-fuchsia-600/30 to-violet-600/30 border-2 border-violet-500/40 flex items-center justify-center mb-2">
                      <span className="text-base sm:text-lg font-bold text-violet-200">
                        {speaker.name.slice(0, 2).toUpperCase()}
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white truncate max-w-full">
                      {speaker.name} {isSelf ? '(You)' : ''}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      {speaker.hasMic || (isSelf && !isMicMuted) ? (
                        <Mic className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <MicOff className="w-3 h-3 text-rose-400" />
                      )}
                      <span className="text-[11px] text-slate-400 capitalize">{speaker.role}</span>
                    </div>

                    {isHost && !isSelf && speaker.role === 'speaker' && (
                      <button
                        onClick={() => studio.demotePodcastSpeaker?.(speaker.id)}
                        className="mt-2 px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-rose-600/30 text-[10px] text-slate-300 hover:text-rose-200 flex items-center gap-1"
                      >
                        <UserMinus className="w-3 h-3" />
                        <span>Move to Audience</span>
                      </button>
                    )}
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        </div>

        {/* Audience Gallery */}
        <div className="flex-1 min-h-[160px] bg-[#151C2E]/60 border border-white/8 rounded-2xl p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold tracking-wider uppercase text-slate-400">
              Audience ({listeners.length})
            </span>

            {!canSpeak && (
              <Button
                variant={handRaised ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => studio.toggleRaiseHand?.(handRaised)}
                leftIcon={<Hand className="w-3.5 h-3.5" />}
              >
                {handRaised ? 'Hand Raised' : 'Raise Hand to Speak'}
              </Button>
            )}
          </div>

          {listeners.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 text-center">
              No audience listeners yet. Share room code #{room?.roomId} to invite listeners.
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5 overflow-y-auto">
              {listeners.map((listener) => (
                <div
                  key={listener.id}
                  className={`p-2.5 rounded-xl bg-[#0B1020] border flex flex-col items-center text-center ${
                    listener.handRaised ? 'border-amber-400/60' : 'border-white/5'
                  }`}
                >
                  <div className="relative w-9 h-9 rounded-full bg-slate-800 flex items-center justify-center text-xs font-bold text-slate-300 mb-1">
                    {listener.name.slice(0, 2).toUpperCase()}
                    {listener.handRaised && (
                      <span className="absolute -top-1 -right-1 text-xs">✋</span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-200 truncate w-full font-medium">
                    {listener.name}
                  </span>

                  {isHost && (
                    <button
                      onClick={() => studio.promotePodcastSpeaker?.(listener.id)}
                      className="mt-1.5 px-2 py-0.5 rounded bg-violet-600/20 hover:bg-violet-600 text-[10px] text-violet-300 hover:text-white flex items-center gap-0.5 font-bold"
                    >
                      <CheckCircle className="w-2.5 h-2.5" />
                      <span>Invite</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        </div>

        {/* Bottom Dock */}
        <div
          className={`${
            isMobileUI
              ? 'mt-2 bg-[#0B101E]/95 backdrop-blur-xl border-t border-white/10 px-3 py-2.5 pb-safe -mx-3 -mb-3 sm:-mx-5 sm:-mb-5'
              : 'mt-4 pt-3 border-t border-white/8'
          } flex items-center justify-center flex-wrap gap-2.5 sm:gap-3 shrink-0`}
        >
          {canSpeak && (
            <>
              <Button
                variant={!isMicMuted ? 'secondary' : 'danger'}
                size="sm"
                onClick={() => studio.toggleMicrophone?.()}
                leftIcon={!isMicMuted ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
              >
                {!isMicMuted ? 'Mute' : 'Unmute'}
              </Button>

              <Button
                variant={isCameraEnabled ? 'primary' : 'outline'}
                size="sm"
                onClick={() => studio.toggleCamera?.()}
                leftIcon={isCameraEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              >
                <span className="hidden sm:inline">{isCameraEnabled ? 'Cam On' : 'Cam'}</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setMediaTab('audio-file');
                  setMediaOpen(true);
                }}
                leftIcon={<Music className="w-4 h-4 text-cyan-400" />}
              >
                <span className="hidden sm:inline">Device Audio</span>
              </Button>
            </>
          )}

          {!canSpeak && (
            <Button
              variant={handRaised ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => studio.toggleRaiseHand?.(handRaised)}
              leftIcon={<Hand className="w-4 h-4" />}
            >
              {handRaised ? 'Lower Hand' : 'Raise Hand'}
            </Button>
          )}

          {isHost && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setMediaTab('screen');
                setMediaOpen(true);
              }}
              leftIcon={<Monitor className="w-4 h-4" />}
            >
              <span className="hidden sm:inline">Screen</span>
            </Button>
          )}

          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              studio.leaveRoom();
              onLeave();
            }}
            leftIcon={<LogOut className="w-4 h-4" />}
          >
            Leave
          </Button>
        </div>
      </div>

      {/* Activity Sidebar (Desktop side panel or Mobile Bottom Sheet) */}
      {showSidebar && (
        <aside
          className={
            isMobileUI
              ? 'fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end'
              : 'w-80 xl:w-96 border-l border-white/8 bg-[#0A0F1D] flex flex-col shrink-0'
          }
        >
          <div
            className={
              isMobileUI
                ? 'w-full h-[76vh] rounded-t-3xl bg-[#0A0F1D] border-t border-white/15 flex flex-col overflow-hidden'
                : 'flex-1 flex flex-col min-h-0'
            }
          >
            {isMobileUI && (
              <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between bg-[#0B101E]">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Podcast Activity
                </span>
                <button
                  onClick={() => setShowSidebar(false)}
                  className="p-1.5 rounded-lg bg-white/5 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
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
        initialTab={mediaTab}
        onClose={() => setMediaOpen(false)}
        studio={studio}
      />
    </div>
  );
};
