import React, { useState, useEffect } from 'react';
import { useWebRTCStudio } from '../webrtc/useWebRTCStudio';
import { useRoomStore, useIsHost } from '../store/roomStore';
import { CoupleRoomInterface } from '../components/studio/CoupleRoomInterface';
import { PrivateRoomStage } from '../components/studio/PrivateRoomStage';
import { PodcastRoomStage } from '../components/studio/PodcastRoomStage';
import { ClassroomStage } from '../components/studio/ClassroomStage';
import { RemoteSupportStage } from '../components/studio/RemoteSupportStage';
import { StudioStage } from '../components/studio/StudioStage';
import { ReactionsOverlay } from '../components/studio/ReactionsOverlay';
import { Loader2, Volume2, AlertTriangle } from 'lucide-react';

interface RoomPageProps {
  roomId: string;
  userName: string;
  password?: string;
  onLeave: () => void;
}

export const RoomPage: React.FC<RoomPageProps> = ({ roomId, userName, password, onLeave }) => {
  const studio = useWebRTCStudio(roomId, userName, password);
  const isHost = useIsHost();
  const room = useRoomStore((s) => s.room);
  const screenShareState = useRoomStore((s) => s.screenShareState);
  const isSharing = screenShareState === 'Sharing';
  const isWaitingForHost = useRoomStore((s) => s.isWaitingForHost);
  const waitingRoomInfo = useRoomStore((s) => s.waitingRoomInfo);
  const isMicMuted = useRoomStore((s) => s.isMicMuted);
  const localShareStream = useRoomStore((s) => s.localShareStream);
  const remoteMediaStream = useRoomStore((s) => s.remoteMediaStream);
  const pendingJoinRequests = useRoomStore((s) => s.pendingJoinRequests);
  const activeSpeakerIds = useRoomStore((s) => s.activeSpeakerIds);
  const localParticipant = useRoomStore((s) => s.localParticipant);
  const participants = useRoomStore((s) => s.participants);
  const isCameraEnabled = useRoomStore((s) => s.isCameraEnabled);
  const localCameraStream = useRoomStore((s) => s.localCameraStream);
  const remoteCameraStreams = useRoomStore((s) => s.remoteCameraStreams);
  const canPlaybackAudio = useRoomStore((s) => s.canPlaybackAudio);
  const isHostRecovering = useRoomStore((s) => s.isHostRecovering);
  const recoveryGraceRemaining = useRoomStore((s) => s.recoveryGraceRemaining);

  const [recoveryCountdown, setRecoveryCountdown] = useState(recoveryGraceRemaining);
  useEffect(() => {
    setRecoveryCountdown(recoveryGraceRemaining);
    if (!isHostRecovering) return;
    const t = setInterval(() => {
      setRecoveryCountdown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [isHostRecovering, recoveryGraceRemaining]);

  const [annotations, setAnnotations] = useState<any[]>([]);
  useEffect(() => {
    const handleAnnotation = (e: any) => {
      if (e.detail) {
        setAnnotations((prev) => [...prev.slice(-4), { ...e.detail, id: Date.now().toString() }]);
      }
    };
    const handleClear = () => setAnnotations([]);
    window.addEventListener('musica:annotation', handleAnnotation);
    window.addEventListener('musica:annotations_clear', handleClear);
    return () => {
      window.removeEventListener('musica:annotation', handleAnnotation);
      window.removeEventListener('musica:annotations_clear', handleClear);
    };
  }, []);

  if (!roomId || !userName) {
    return (
      <div className="h-dvh-safe w-full bg-[#0B1020] flex flex-col items-center justify-center text-center p-6 space-y-4">
        <Loader2 className="w-10 h-10 text-violet-400 animate-spin" />
        <p className="text-sm font-semibold text-slate-300">Connecting to Musica Studio...</p>
      </div>
    );
  }

  if (!room && !isWaitingForHost) {
    return (
      <div className="h-dvh-safe w-full bg-[#0B1020] flex flex-col items-center justify-center text-center p-6 space-y-4">
        <Loader2 className="w-10 h-10 text-violet-400 animate-spin" />
        <p className="text-sm font-semibold text-slate-300">Joining room {roomId}...</p>
        <p className="text-xs text-slate-500">Establishing LiveKit SFU connection</p>
      </div>
    );
  }

  if (isWaitingForHost) {
    return (
      <div className="h-dvh-safe w-full bg-[#0B1020] flex flex-col relative select-none pt-safe pb-safe">
        <header className="flex items-center justify-start p-5">
          <button
            onClick={() => {
              studio.leaveRoom();
              onLeave();
            }}
            className="text-slate-300 p-2 -ml-2"
            aria-label="Leave waiting room"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6"></polyline>
            </svg>
          </button>
        </header>

        <div className="flex-1 flex flex-col items-center justify-center px-6">
          <div className="relative w-28 h-28 flex items-center justify-center mb-6">
            <div className="absolute inset-0 rounded-full border-4 border-slate-800 border-t-violet-500 border-r-purple-500 animate-spin" />
            <div
              className="absolute inset-2 rounded-full border-4 border-slate-800 border-b-cyan-400 animate-spin"
              style={{ animationDirection: 'reverse', animationDuration: '1.5s' }}
            />
          </div>

          <h2 className="text-xl font-bold text-white mb-2">Waiting for Host</h2>
          <p className="text-sm text-slate-400 text-center max-w-xs mb-8">
            Please wait while the host admits you to the session...
          </p>

          <div className="w-full max-w-sm rounded-3xl bg-[#151C2E] border border-white/8 p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-white">{waitingRoomInfo?.roomName || 'Studio Room'}</h3>
              <p className="text-xs text-slate-400 mt-1">Room ID: {roomId}</p>
            </div>
            <div className="text-xs text-slate-300">Host: {waitingRoomInfo?.hostName || 'Host'}</div>
          </div>
        </div>
      </div>
    );
  }

  const renderRoomExperience = () => {
    switch (room?.roomType) {
      case 'private': {
        const localId = localParticipant?.id;
        const remoteList = participants.filter((p) => (localId ? p.id !== localId : p.name !== userName));
        const peer = remoteList[0];
        const peerCameraStream = peer ? remoteCameraStreams[peer.id] : null;

        return (
          <PrivateRoomStage
            localParticipantName={userName}
            isHost={isHost}
            hasLocalVideo={isCameraEnabled}
            hasLocalAudio={!isMicMuted}
            isScreenSharing={isSharing}
            localStream={localCameraStream || localShareStream}
            remoteStream={peerCameraStream || remoteMediaStream}
            pendingRequests={pendingJoinRequests}
            studio={studio}
            remoteParticipants={remoteList.map((p) => ({
              identity: p.id,
              name: p.name,
              hasMic: p.hasMic || activeSpeakerIds.includes(p.id) || p.presence === 'Speaking',
              hasCamera: p.hasCamera || !!remoteCameraStreams[p.id],
              isSpeaking: activeSpeakerIds.includes(p.id) || p.presence === 'Speaking',
            }))}
            onToggleMic={() => studio.toggleMicrophone?.()}
            onToggleCamera={() => studio.toggleCamera?.()}
            onToggleScreenShare={() => {
              if (isSharing) studio.stopScreenShare();
              else studio.startScreenShare();
            }}
            onEndCall={() => {
              studio.leaveRoom();
              onLeave();
            }}
            onAdmitUser={(sid) => studio.admitUser?.(sid)}
            onDenyUser={(sid) => studio.denyUser?.(sid)}
          />
        );
      }

      case 'podcast':
        return <PodcastRoomStage studio={studio} onLeave={onLeave} />;

      case 'classroom': {
        const isHandRaised = participants.find((p) => p.name === userName)?.handRaised || false;
        const activePresentationStream = isHost ? localShareStream : remoteMediaStream;

        return (
          <ClassroomStage
            isTeacher={isHost}
            teacherName={room.hostName}
            hasLocalAudio={!isMicMuted}
            isScreenSharing={isSharing}
            presentationStream={activePresentationStream}
            studio={studio}
            students={participants
              .filter((p) => p.name !== room.hostName)
              .map((p) => ({
                identity: p.id,
                name: p.name,
                handRaised: p.handRaised,
              }))}
            handRaised={isHandRaised}
            onToggleMic={() => studio.toggleMicrophone?.()}
            onToggleScreenShare={() => {
              if (isSharing) studio.stopScreenShare();
              else studio.startScreenShare();
            }}
            onToggleRaiseHand={() => studio.toggleRaiseHand?.(isHandRaised)}
            onVotePoll={(idx) => studio.voteClassroomPoll(idx)}
            onLeave={() => {
              studio.leaveRoom();
              onLeave();
            }}
          />
        );
      }

      case 'remote-support':
      case 'remote_support': {
        const supportScreenStream = localShareStream || remoteMediaStream;
        return (
          <RemoteSupportStage
            sessionCode={roomId}
            isTechnician={!isHost}
            customerName={room.hostName}
            technicianName={participants.find((p) => p.name !== room.hostName)?.name || 'Technician'}
            isScreenSharing={isSharing}
            hasLocalAudio={!isMicMuted}
            screenStream={supportScreenStream}
            annotations={annotations}
            studio={studio}
            onToggleMic={() => studio.toggleMicrophone?.()}
            onToggleScreenShare={() => {
              if (isSharing) studio.stopScreenShare();
              else studio.startScreenShare();
            }}
            onStopSession={() => {
              studio.leaveRoom();
              onLeave();
            }}
            onSendAnnotation={(ann) => {
              studio.sendSupportAnnotation(ann);
              setAnnotations((prev) => [...prev.slice(-4), { ...ann, id: Date.now().toString() }]);
            }}
            onClearAnnotations={() => studio.clearSupportAnnotations()}
          />
        );
      }

      case 'couple':
        return <CoupleRoomInterface studio={studio} onLeave={onLeave} />;

      case 'studio':
      default:
        return <StudioStage studio={studio} onLeave={onLeave} />;
    }
  };

  return (
    <div className="h-dvh-safe w-full bg-[#0B1020] overflow-hidden flex flex-col relative select-none pt-safe">
      {/* Stacked Non-Overlapping Top Banners */}
      {!canPlaybackAudio && (
        <div className="shrink-0 z-40 px-3 pt-2 pb-2 bg-[#0B1020]/95 border-b border-white/10">
          <div className="mx-auto max-w-md">
            <button
              onClick={() => studio.unlockAudio?.()}
              className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-cyan-600 to-violet-600 text-white text-xs font-bold shadow-2xl flex items-center justify-center gap-2 animate-pulse"
            >
              <Volume2 className="w-4 h-4" />
              <span>Tap to Enable Room Audio Playback</span>
            </button>
          </div>
        </div>
      )}

      {/* HOST RECOVERY BANNER */}
      {isHostRecovering && !isHost && (
        <div className="shrink-0 z-40 px-3 pt-2 pb-2 bg-[#0B1020]/95 border-b border-amber-500/20">
          <div className="mx-auto max-w-md">
            <div className="p-3 rounded-2xl bg-amber-500/20 backdrop-blur-xl border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center justify-center gap-2 shadow-xl">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Host reconnecting... {recoveryCountdown}s remaining</span>
            </div>
          </div>
        </div>
      )}

      {/* GLOBAL HOST ADMISSION NOTIFICATION BANNER */}
      {isHost && pendingJoinRequests.length > 0 && (
        <div className="shrink-0 z-40 px-3 pt-2 pb-2 bg-[#0B1020]/95 border-b border-violet-500/25">
          <div className="mx-auto max-w-lg">
            <div className="bg-[#151C2E]/95 backdrop-blur-xl border border-violet-500/40 text-white p-3 rounded-2xl shadow-2xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center shrink-0">
                  <span>👋</span>
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-xs sm:text-sm text-white truncate">
                    {pendingJoinRequests[0].name} wants to join
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">
                    {pendingJoinRequests.length > 1
                      ? `+ ${pendingJoinRequests.length - 1} more waiting`
                      : 'Waiting room request'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => studio.denyUser?.(pendingJoinRequests[0].socketId)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 text-slate-300"
                >
                  Decline
                </button>
                <button
                  onClick={() => studio.admitUser?.(pendingJoinRequests[0].socketId)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-violet-600 text-white"
                >
                  Admit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ReactionsOverlay />
      <div className="flex-1 min-h-0 w-full relative overflow-hidden">
        {renderRoomExperience()}
      </div>
    </div>
  );
};
