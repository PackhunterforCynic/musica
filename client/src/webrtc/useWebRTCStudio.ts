import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  SOCKET_EVENTS,
  ScreenShareState,
  ChatMessage,
  EmojiReaction,
  Participant,
  ConnectionQuality,
  Track,
  SharedFileMeta,
  WhiteboardStroke,
  ClassroomPoll,
  DeviceAudioStreamState,
} from '@musica/shared';
import { useRoomStore } from '../store/roomStore';
import { liveKitManager, ScreenSharePreset } from '../livekit/LiveKitManager';
import { peerManager } from './PeerManager';
import { mediaManager } from './MediaManager';
import { connectionManager } from './ConnectionManager';
import { notificationService } from '../services/NotificationService';
import { deviceAudioStreamer } from '../services/DeviceAudioStreamer';
import { SERVER_URL } from '../config/api';

export function useWebRTCStudio(roomId?: string, userName?: string, password?: string) {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!roomId || !userName) return;

    const socket = io(SERVER_URL, {
      reconnectionAttempts: 8,
      reconnectionDelay: 1500,
      withCredentials: true,
    });
    socketRef.current = socket;

    peerManager.initialize(socket);
    connectionManager.setOnQualityUpdate((quality: ConnectionQuality) => {
      useRoomStore.getState().setConnectionQuality(quality);
    });

    socket.on('connect', () => {
      let hostAuthToken: string | undefined;
      try {
        const raw = sessionStorage.getItem(`musica_session_${roomId.trim().toUpperCase()}`);
        if (raw) {
          hostAuthToken = JSON.parse(raw)?.hostAuthToken;
        }
      } catch {}
      socket.emit(SOCKET_EVENTS.JOIN_ROOM, { roomId, name: userName, password, hostAuthToken });
    });

    socket.on(SOCKET_EVENTS.ROOM_JOINED_SUCCESS, (data: any) => {
      useRoomStore.getState().setRoomData(data.room, data.localParticipant);
      useRoomStore.getState().setParticipants(data.participants || []);
      useRoomStore.getState().setConnectionQuality('Good');
      if (data.queue) {
        useRoomStore.getState().setQueue(data.queue);
      }
      if (data.currentTrack) {
        useRoomStore.getState().setCurrentTrack(data.currentTrack);
      }
      if (data.isRecovering) {
        useRoomStore.getState().setHostRecovering(true, 60);
      }

      if (data.livekit?.token) {
        const lk = data.livekit;
        const sfuUrl =
          lk.serverUrl && !lk.serverUrl.includes('127.0.0.1') && !lk.serverUrl.includes('localhost')
            ? lk.serverUrl
            : (import.meta as any).env?.VITE_LIVEKIT_URL || 'wss://musica-t6p6knyc.livekit.cloud';
        liveKitManager.connect(sfuUrl, lk.token).catch((err) => {
          console.warn('[Studio] LiveKit connection warning:', err);
        });
      }

      if (data.localParticipant?.role !== 'host' && data.room?.screenShareState === 'Sharing') {
        socket.emit(SOCKET_EVENTS.REQUEST_MEDIA_STREAM, {});
      }
    });

    socket.on(SOCKET_EVENTS.JOIN_REQUEST_SUBMITTED, (data: { roomName?: string; hostName?: string }) => {
      useRoomStore.getState().setWaitingForHost(true, data);
    });

    socket.on(SOCKET_EVENTS.JOIN_REQUEST_RECEIVED, (data: { socketId: string; name: string; timestamp: string }) => {
      useRoomStore.getState().addPendingJoinRequest(data);
      notificationService.playSound('hand');
      notificationService.showToast(`🔔 ${data.name} is waiting in the lobby to join!`, 'warning', 'Waiting Room', 5000);
    });

    socket.on(SOCKET_EVENTS.JOIN_REQUEST_DENIED, (data: { reason: string }) => {
      useRoomStore.getState().setWaitingForHost(false, null);
      notificationService.showToast(data.reason || 'Host declined your request.', 'error', 'Entry Denied', 5000);
      disconnectStudio();
    });

    socket.on(SOCKET_EVENTS.PARTICIPANT_JOINED, (data: { participant: Participant }) => {
      useRoomStore.getState().addParticipant(data.participant);
      notificationService.playSound('join');
      notificationService.showToast(`${data.participant.name} joined the studio.`, 'info', 'User Joined', 2500);

      const localRole = useRoomStore.getState().localParticipant?.role;
      const shareState = useRoomStore.getState().screenShareState;
      if (localRole === 'host' && shareState === 'Sharing' && !liveKitManager.isConnected()) {
        peerManager.connectToAudienceMember(data.participant.id);
      }
    });

    socket.on(SOCKET_EVENTS.PARTICIPANT_LEFT, (data: { socketId: string; name: string }) => {
      useRoomStore.getState().removeParticipant(data.socketId);
      useRoomStore.getState().setRemoteCameraStream(data.socketId, null);
      peerManager.closePeer(data.socketId);
      notificationService.playSound('leave');
      if (data.name) {
        notificationService.showToast(`${data.name} left the room.`, 'info', undefined, 2000);
      }
    });

    socket.on(SOCKET_EVENTS.PARTICIPANT_UPDATED, (data: { participant?: Participant; participantId?: string; updates?: Partial<Participant> }) => {
      if (data.participant) {
        useRoomStore.getState().updateParticipant(data.participant.id, data.participant);
      } else if (data.participantId && data.updates) {
        useRoomStore.getState().updateParticipant(data.participantId, data.updates);
      }
    });

    socket.on(SOCKET_EVENTS.CHAT_RECEIVE, (data: { message: ChatMessage }) => {
      useRoomStore.getState().addChatMessage(data.message);
      if (data.message.senderId !== socket.id) {
        notificationService.playSound('reaction');
      }
    });

    socket.on(SOCKET_EVENTS.REACTION_RECEIVE, (data: { reaction: EmojiReaction }) => {
      useRoomStore.getState().addReaction(data.reaction);
      if (data.reaction.senderId !== socket.id) {
        notificationService.playSound('reaction');
      }
    });

    socket.on(SOCKET_EVENTS.HAND_STATE_CHANGED, (data: { participant: Participant; raised: boolean }) => {
      useRoomStore.getState().updateParticipant(data.participant.id, { handRaised: data.raised });
      if (data.raised) {
        notificationService.playSound('hand');
        notificationService.showToast(`✋ ${data.participant.name} raised their hand!`, 'warning', 'Raised Hand', 4000);
      }
    });

    socket.on(SOCKET_EVENTS.ROOM_LOCK_CHANGED, (data: { locked: boolean }) => {
      useRoomStore.getState().updateRoomStatus({ locked: data.locked });
      notificationService.showToast(data.locked ? '🔒 Room is now locked.' : '🔓 Room unlocked.', 'info');
    });

    socket.on(SOCKET_EVENTS.ROOM_SETTINGS_UPDATED, (data: { settings: any }) => {
      const currentRoom = useRoomStore.getState().room;
      if (currentRoom) {
        useRoomStore.getState().updateRoomStatus({ settings: data.settings });
      }
    });

    socket.on(SOCKET_EVENTS.SCREEN_SHARE_STATE_UPDATED, (data: { state: ScreenShareState; sharerId?: string; sharerName?: string }) => {
      useRoomStore.getState().setScreenShareState(data.state);
      if (data.state === 'Sharing') {
        useRoomStore.getState().setSharerInfo(data.sharerId || null, data.sharerName || null);
      }
      if (data.state === 'Stopped' || data.state === 'Idle') {
        useRoomStore.getState().setRemoteMediaStream(null);
        useRoomStore.getState().setSharerInfo(null, null);
      }
    });

    socket.on(SOCKET_EVENTS.YOUTUBE_SHARE_STARTED, (data: { videoId: string; currentTime?: number; isPlaying?: boolean; timestamp?: number }) => {
      useRoomStore.getState().setYoutubeSync({
        videoId: data.videoId,
        currentTime: data.currentTime || 0,
        isPlaying: data.isPlaying !== undefined ? data.isPlaying : true,
        updatedAt: data.timestamp || Date.now(),
      });
      notificationService.showToast('📺 Host started a YouTube Watch Party!', 'success');
    });

    socket.on(SOCKET_EVENTS.YOUTUBE_SHARE_STOPPED, () => {
      useRoomStore.getState().setYoutubeVideoId(null);
    });

    socket.on(SOCKET_EVENTS.YOUTUBE_SYNC_UPDATED, (data: { videoId: string; currentTime: number; isPlaying: boolean; timestamp?: number }) => {
      useRoomStore.getState().setYoutubeSync({
        videoId: data.videoId,
        currentTime: data.currentTime,
        isPlaying: data.isPlaying,
        updatedAt: data.timestamp || Date.now(),
      });
    });

    socket.on(SOCKET_EVENTS.SUPPORT_ANNOTATION_BROADCAST, (data: { annotation: any }) => {
      window.dispatchEvent(new CustomEvent('musica:annotation', { detail: data.annotation }));
    });

    socket.on(SOCKET_EVENTS.SUPPORT_ANNOTATIONS_CLEAR, () => {
      window.dispatchEvent(new CustomEvent('musica:annotations_clear'));
    });

    socket.on(SOCKET_EVENTS.CLASSROOM_POLL_BROADCAST, (data: { optionIndex?: number; poll?: ClassroomPoll }) => {
      if (data.poll) {
        useRoomStore.getState().setActivePoll(data.poll);
      }
      window.dispatchEvent(new CustomEvent('musica:poll_vote', { detail: data }));
    });

    socket.on(SOCKET_EVENTS.WHITEBOARD_STROKE, (data: { stroke: WhiteboardStroke }) => {
      if (data.stroke) {
        useRoomStore.getState().addWhiteboardStroke(data.stroke);
      }
    });

    socket.on(SOCKET_EVENTS.WHITEBOARD_CLEAR, () => {
      useRoomStore.getState().setWhiteboardStrokes([]);
    });

    socket.on(SOCKET_EVENTS.NOTES_UPDATED, (data: { notes: string }) => {
      if (typeof data.notes === 'string') {
        useRoomStore.getState().setSharedNotes(data.notes);
      }
    });

    socket.on(SOCKET_EVENTS.FILE_SHARED, (data: { file: SharedFileMeta }) => {
      if (data.file) {
        useRoomStore.getState().addSharedFile(data.file);
        notificationService.showToast(`📎 ${data.file.uploadedBy} shared ${data.file.name}`, 'info');
      }
    });

    socket.on(SOCKET_EVENTS.AUDIO_STREAM_UPDATED, (data: { audioStreamState: DeviceAudioStreamState | null }) => {
      useRoomStore.getState().setAudioStreamState(data.audioStreamState);
    });

    socket.on(SOCKET_EVENTS.PODCAST_RECORDING_UPDATED, (data: { isRecording: boolean }) => {
      useRoomStore.getState().setIsRecording(Boolean(data.isRecording));
      notificationService.showToast(
        data.isRecording ? '🔴 Podcast recording started' : '⏹️ Podcast recording stopped',
        data.isRecording ? 'warning' : 'info'
      );
    });

    socket.on(SOCKET_EVENTS.QUEUE_UPDATED, (data: { queue: any[]; action?: string; item?: any }) => {
      useRoomStore.getState().setQueue(data.queue || []);
      if (data.action === 'added' && data.item) {
        notificationService.showToast(`🎵 Added to queue: ${data.item.track.title}`, 'info');
      }
    });

    socket.on(SOCKET_EVENTS.QUEUE_TRACK_STARTED, (data: { currentTrack: any; queue: any[] }) => {
      useRoomStore.getState().setCurrentTrack(data.currentTrack);
      useRoomStore.getState().setQueue(data.queue || []);
      if (data.currentTrack?.track?.title) {
        notificationService.showToast(`▶ Now Playing: ${data.currentTrack.track.title}`, 'success');
      }
    });

    socket.on(SOCKET_EVENTS.WEBRTC_OFFER, (payload: { senderSocketId: string; sdp: any }) => {
      peerManager.handleOffer(payload.senderSocketId, payload.sdp);
    });

    socket.on(SOCKET_EVENTS.WEBRTC_ANSWER, (payload: { senderSocketId: string; sdp: any }) => {
      peerManager.handleAnswer(payload.senderSocketId, payload.sdp);
    });

    socket.on(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, (payload: { senderSocketId: string; candidate: any }) => {
      peerManager.handleIceCandidate(payload.senderSocketId, payload.candidate);
    });

    socket.on(SOCKET_EVENTS.SFU_TOKEN_RESPONSE, (tokenData: any) => {
      if (tokenData?.token) {
        const sfuUrl =
          tokenData.serverUrl && !tokenData.serverUrl.includes('127.0.0.1') && !tokenData.serverUrl.includes('localhost')
            ? tokenData.serverUrl
            : (import.meta as any).env?.VITE_LIVEKIT_URL || 'wss://musica-t6p6knyc.livekit.cloud';
        liveKitManager.connect(sfuUrl, tokenData.token).catch((err) => {
          console.warn('[Studio] LiveKit connection on token response warning:', err);
        });
      }
    });

    socket.on(SOCKET_EVENTS.REQUEST_MEDIA_STREAM, (payload: { requesterSocketId: string }) => {
      const localRole = useRoomStore.getState().localParticipant?.role;
      if (localRole === 'host' && useRoomStore.getState().screenShareState === 'Sharing' && !liveKitManager.isConnected()) {
        peerManager.connectToAudienceMember(payload.requesterSocketId);
      }
    });

    socket.on(SOCKET_EVENTS.HOST_DISCONNECTED_RECOVERY, (data: { graceSeconds: number }) => {
      useRoomStore.getState().setHostRecovering(true, data.graceSeconds);
      notificationService.playSound('alert');
      notificationService.showToast('⚠️ Host disconnected. Waiting up to 60s for reconnection...', 'warning', 'Host Disconnected', 6000);
    });

    socket.on(SOCKET_EVENTS.HOST_RECOVERED_SUCCESS, () => {
      useRoomStore.getState().setHostRecovering(false);
      notificationService.playSound('join');
      notificationService.showToast('✅ Host reconnected! Broadcast resumed.', 'success', 'Host Reconnected', 3500);
    });

    socket.on(SOCKET_EVENTS.HOST_TRANSFERRED, (data: { previousHostName: string; newHostName: string; newHostId: string }) => {
      useRoomStore.getState().updateRoomStatus({ hostName: data.newHostName, hostId: data.newHostId });
      notificationService.showToast(`👑 ${data.newHostName} is now the host of this room.`, 'info', 'Host Transferred', 4000);
      if (data.newHostId === socketRef.current?.id) {
        useRoomStore.getState().setLocalParticipantRole('host');
        notificationService.playSound('join');
      }
    });

    socket.on(SOCKET_EVENTS.USER_KICKED, () => {
      notificationService.playSound('alert');
      notificationService.showToast('You have been kicked from the room by the host.', 'error', 'Kicked', 6000);
      disconnectStudio();
    });

    socket.on(SOCKET_EVENTS.USER_BANNED, () => {
      notificationService.playSound('alert');
      notificationService.showToast('You have been banned from this studio room.', 'error', 'Banned', 6000);
      disconnectStudio();
    });

    socket.on(SOCKET_EVENTS.ROOM_ENDED_BY_HOST, (data: { reason: string }) => {
      notificationService.playSound('alert');
      notificationService.showToast(data.reason || 'Host ended the broadcast.', 'info', 'Broadcast Ended', 5000);
      disconnectStudio();
    });

    socket.on(SOCKET_EVENTS.ERROR_NOTIFICATION, (data: { message: string }) => {
      notificationService.showToast(data.message || 'An unexpected socket error occurred.', 'error', 'Error');
    });

    return () => {
      disconnectStudio();
    };
  }, [roomId, userName, password]);

  const disconnectStudio = () => {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    deviceAudioStreamer.stopStream();
    liveKitManager.disconnect();
    peerManager.closeAll();
    mediaManager.stopStream();
    useRoomStore.getState().resetRoomState();
  };

  const emitPresenceMedia = (patch: { status?: string; hasMic?: boolean; hasCamera?: boolean }) => {
    socketRef.current?.emit(SOCKET_EVENTS.PRESENCE_UPDATE, patch);
  };

  // Screen Sharing (SFU primary, P2P fallback only when SFU disconnected)
  const startScreenShare = async (
    includeSystemAudio = true,
    includeMic = false,
    preset: ScreenSharePreset = '1080p30'
  ) => {
    const socket = socketRef.current;
    if (!socket) return;

    try {
      useRoomStore.getState().setScreenShareState('Preparing');
      socket.emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_CHANGE, { state: 'Preparing' });

      if (liveKitManager.isConnected()) {
        const success = await liveKitManager.startScreenShare(includeSystemAudio, preset);
        if (success) {
          socket.emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_CHANGE, { state: 'Sharing' });
          if (includeMic) {
            await liveKitManager.setMicrophoneEnabled(true);
            emitPresenceMedia({ hasMic: true, status: 'Speaking' });
          }
          return;
        }
        if (liveKitManager.lastScreenShareCancelled) {
          useRoomStore.getState().setScreenShareState('Idle');
          socket.emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_CHANGE, { state: 'Idle' });
          return;
        }
      }

      // Fallback P2P WebRTC screen share when LiveKit SFU is unavailable
      const stream = await mediaManager.startScreenShare({ includeSystemAudio, includeMic });
      useRoomStore.getState().setLocalShareStream(stream);
      useRoomStore.getState().setIsScreenSharing(true);
      useRoomStore.getState().setScreenShareState('Sharing');
      socket.emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_CHANGE, { state: 'Sharing' });

      peerManager.setLocalMediaStream(stream);
      const roster = useRoomStore.getState().participants;
      roster.forEach((p) => {
        if (p.id !== socket.id) {
          peerManager.connectToAudienceMember(p.id);
        }
      });

      stream.getVideoTracks()[0].onended = () => {
        stopScreenShare();
      };
    } catch (err: any) {
      useRoomStore.getState().setScreenShareState('Idle');
      useRoomStore.getState().setIsScreenSharing(false);
      socket.emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_CHANGE, { state: 'Idle' });
      notificationService.showToast(err.message || 'Failed to start screen share', 'error', 'Media Error');
    }
  };

  const stopScreenShare = () => {
    const socket = socketRef.current;
    if (liveKitManager.isConnected()) {
      liveKitManager.stopScreenShare();
    }
    mediaManager.stopStream();
    peerManager.setLocalMediaStream(null);
    useRoomStore.getState().setLocalShareStream(null);
    useRoomStore.getState().setIsScreenSharing(false);
    useRoomStore.getState().setScreenShareState('Stopped');
    if (socket) {
      socket.emit(SOCKET_EVENTS.SCREEN_SHARE_STATE_CHANGE, { state: 'Stopped' });
    }
  };

  // Device Audio Streaming (Local File / System Audio / Mic Mix)
  const publishDeviceAudioOutput = async (track: MediaStreamTrack, qualityMode: 'voice' | 'music') => {
    const socket = socketRef.current;
    const lp = useRoomStore.getState().localParticipant;

    if (liveKitManager.isConnected()) {
      await liveKitManager.publishCustomAudioTrack(track, qualityMode);
    } else {
      const stream = new MediaStream([track]);
      useRoomStore.getState().setLocalAudioStream(stream);
      peerManager.setLocalMediaStream(stream);
      useRoomStore.getState().participants.forEach((p) => {
        if (p.id !== socket?.id) peerManager.connectToAudienceMember(p.id);
      });
    }

    const meta = deviceAudioStreamer.toRoomStreamState(lp?.id || socket?.id || 'local', lp?.name || userName || 'Broadcaster');
    useRoomStore.getState().setAudioStreamState(meta);
    socket?.emit(SOCKET_EVENTS.AUDIO_STREAM_UPDATE, { audioStreamState: meta });
  };

  const startDeviceAudioFile = async (index?: number) => {
    try {
      const track = await deviceAudioStreamer.startFileStream(index);
      const snap = deviceAudioStreamer.getSnapshot();
      await publishDeviceAudioOutput(track, snap.qualityMode);
      notificationService.showToast('🎵 Streaming device audio file to room', 'success');
      return true;
    } catch (err: any) {
      notificationService.showToast(err.message || 'Could not start device audio file', 'error');
      return false;
    }
  };

  const startDeviceSystemAudio = async (qualityMode: 'voice' | 'music' = 'music') => {
    try {
      const track = await deviceAudioStreamer.startSystemAudioStream(qualityMode, () => {
        stopDeviceAudioStream();
      });
      await publishDeviceAudioOutput(track, qualityMode);
      notificationService.showToast('🔊 Streaming system/device audio to room', 'success');
      return true;
    } catch (err: any) {
      notificationService.showToast(err.message || 'System audio capture failed or cancelled', 'warning');
      return false;
    }
  };

  const toggleDeviceAudioPlayPause = () => {
    const playing = deviceAudioStreamer.togglePlayPause();
    const lp = useRoomStore.getState().localParticipant;
    const meta = deviceAudioStreamer.toRoomStreamState(lp?.id || 'local', lp?.name || userName || 'Broadcaster');
    useRoomStore.getState().setAudioStreamState(meta);
    socketRef.current?.emit(SOCKET_EVENTS.AUDIO_STREAM_UPDATE, { audioStreamState: meta });
    return playing;
  };

  const stopDeviceAudioStream = async () => {
    deviceAudioStreamer.stopStream();
    await liveKitManager.unpublishCustomAudioTrack();
    useRoomStore.getState().setLocalAudioStream(null);
    useRoomStore.getState().setAudioStreamState(null);
    socketRef.current?.emit(SOCKET_EVENTS.AUDIO_STREAM_UPDATE, { audioStreamState: null });
    notificationService.showToast('Device audio stream stopped', 'info');
  };

  const startAudioOnlyShare = async (includeSystemAudio = false, includeMic = true) => {
    if (includeSystemAudio) {
      if (includeMic) {
        await deviceAudioStreamer.setMicMixEnabled(true).catch(() => {});
      }
      return await startDeviceSystemAudio(useRoomStore.getState().audioQualityMode);
    }
    if (liveKitManager.isConnected()) {
      const ok = await liveKitManager.startAudioOnlyBroadcast();
      if (ok) {
        emitPresenceMedia({ hasMic: true, status: 'Speaking' });
      }
      return ok;
    }
    const stream = await mediaManager.startAudioOnlyShare({ includeSystemAudio, includeMic });
    useRoomStore.getState().setLocalAudioStream(stream);
    peerManager.setLocalMediaStream(stream);
    return true;
  };

  const toggleMicrophone = async () => {
    const enabled = await liveKitManager.toggleMicrophone();
    emitPresenceMedia({ hasMic: enabled, status: enabled ? 'Speaking' : 'Muted' });
    return enabled;
  };

  const toggleCamera = async () => {
    const enabled = await liveKitManager.toggleCamera();
    emitPresenceMedia({ hasCamera: enabled });
    return enabled;
  };

  const flipCamera = async () => {
    await liveKitManager.flipCamera();
  };

  const unlockAudio = async () => {
    return await liveKitManager.unlockAudioPlayback();
  };

  const setMasterVolume = (val: number) => {
    liveKitManager.setMasterVolume(val);
  };

  const setRemoteAudioMuted = (muted: boolean) => {
    liveKitManager.setRemoteAudioMuted(muted);
  };

  const switchDevice = async (kind: MediaDeviceKind, deviceId: string) => {
    await liveKitManager.switchDevice(kind, deviceId);
  };

  const setAudioQualityMode = async (mode: 'voice' | 'music') => {
    deviceAudioStreamer.setQualityMode(mode);
    await liveKitManager.setAudioQualityMode(mode);
  };

  // Room Collaboration & Control Actions
  const sendChatMessage = (text: string) => {
    if (socketRef.current && text.trim()) {
      socketRef.current.emit(SOCKET_EVENTS.CHAT_SEND, { text });
    }
  };

  const sendReaction = (emoji: string) => {
    if (socketRef.current && emoji) {
      socketRef.current.emit(SOCKET_EVENTS.REACTION_SEND, { emoji });
    }
  };

  const toggleRaiseHand = (currentlyRaised: boolean) => {
    if (!socketRef.current) return;
    socketRef.current.emit(currentlyRaised ? SOCKET_EVENTS.LOWER_HAND : SOCKET_EVENTS.RAISE_HAND, {});
  };

  const toggleRoomLock = (currentlyLocked: boolean) => {
    if (!socketRef.current) return;
    socketRef.current.emit(currentlyLocked ? SOCKET_EVENTS.UNLOCK_ROOM : SOCKET_EVENTS.LOCK_ROOM, {});
  };

  const updateRoomSettings = (settings: Record<string, any>) => {
    socketRef.current?.emit(SOCKET_EVENTS.ROOM_SETTINGS_UPDATE, { settings });
  };

  const kickUser = (targetSocketId: string) => {
    if (socketRef.current && targetSocketId) {
      socketRef.current.emit(SOCKET_EVENTS.KICK_USER, { targetSocketId });
    }
  };

  const banUser = (targetSocketId: string, reason = 'Banned by host') => {
    if (socketRef.current && targetSocketId) {
      socketRef.current.emit(SOCKET_EVENTS.BAN_USER, { targetSocketId, reason });
    }
  };

  const transferHost = (targetSocketId: string) => {
    if (socketRef.current && targetSocketId) {
      socketRef.current.emit(SOCKET_EVENTS.HOST_TRANSFER, { targetSocketId });
    }
  };

  const endRoomBroadcast = () => {
    socketRef.current?.emit(SOCKET_EVENTS.END_ROOM, {});
  };

  const leaveRoom = () => {
    socketRef.current?.emit(SOCKET_EVENTS.LEAVE_ROOM, {});
    disconnectStudio();
  };

  const admitUser = (requesterSocketId: string) => {
    if (socketRef.current && requesterSocketId) {
      socketRef.current.emit(SOCKET_EVENTS.ADMIT_USER, { requesterSocketId });
      useRoomStore.getState().removePendingJoinRequest(requesterSocketId);
    }
  };

  const denyUser = (requesterSocketId: string) => {
    if (socketRef.current && requesterSocketId) {
      socketRef.current.emit(SOCKET_EVENTS.DENY_USER, { requesterSocketId });
      useRoomStore.getState().removePendingJoinRequest(requesterSocketId);
    }
  };

  const startYoutubeShare = (videoId: string) => {
    if (socketRef.current && videoId) {
      socketRef.current.emit(SOCKET_EVENTS.YOUTUBE_SHARE_START, { videoId });
      useRoomStore.getState().setYoutubeVideoId(videoId);
    }
  };

  const stopYoutubeShare = () => {
    if (socketRef.current) {
      socketRef.current.emit(SOCKET_EVENTS.YOUTUBE_SHARE_STOP, {});
      useRoomStore.getState().setYoutubeVideoId(null);
    }
  };

  const syncYoutubeState = (videoId: string, currentTime: number, isPlaying: boolean) => {
    if (socketRef.current && videoId) {
      socketRef.current.emit(SOCKET_EVENTS.YOUTUBE_SYNC_STATE, { videoId, currentTime, isPlaying });
      useRoomStore.getState().setYoutubeSync({ videoId, currentTime, isPlaying, updatedAt: Date.now() });
    }
  };

  const addToQueue = (track: Track) => {
    socketRef.current?.emit(SOCKET_EVENTS.QUEUE_ADD, { track });
  };

  const voteQueueItem = (itemId: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.QUEUE_VOTE, { itemId });
  };

  const removeFromQueue = (itemId: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.QUEUE_REMOVE, { itemId });
  };

  const skipQueueTrack = () => {
    socketRef.current?.emit(SOCKET_EVENTS.QUEUE_SKIP, {});
  };

  const reorderQueue = (itemIds: string[]) => {
    socketRef.current?.emit(SOCKET_EVENTS.QUEUE_REORDER, { itemIds });
  };

  const updateNotes = (notes: string) => {
    useRoomStore.getState().setSharedNotes(notes);
    socketRef.current?.emit(SOCKET_EVENTS.NOTES_UPDATE, { notes });
  };

  const shareFile = (file: SharedFileMeta) => {
    socketRef.current?.emit(SOCKET_EVENTS.FILE_SHARE, { file });
  };

  const sendWhiteboardStroke = (stroke: WhiteboardStroke) => {
    useRoomStore.getState().addWhiteboardStroke(stroke);
    socketRef.current?.emit(SOCKET_EVENTS.WHITEBOARD_STROKE, { stroke });
  };

  const clearWhiteboard = () => {
    useRoomStore.getState().setWhiteboardStrokes([]);
    socketRef.current?.emit(SOCKET_EVENTS.WHITEBOARD_CLEAR, {});
  };

  const createClassroomPoll = (question: string, options: string[]) => {
    socketRef.current?.emit(SOCKET_EVENTS.CLASSROOM_POLL_CREATE, { question, options });
  };

  const voteClassroomPoll = (optionIndex: number) => {
    socketRef.current?.emit(SOCKET_EVENTS.CLASSROOM_POLL_VOTE, { optionIndex });
  };

  const promotePodcastSpeaker = (participantId: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.PODCAST_PROMOTE_SPEAKER, { participantId });
  };

  const demotePodcastSpeaker = (participantId: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.PODCAST_DEMOTE_SPEAKER, { participantId });
  };

  const setPodcastRecording = (isRecording: boolean) => {
    useRoomStore.getState().setIsRecording(isRecording);
    socketRef.current?.emit(SOCKET_EVENTS.PODCAST_RECORDING_CHANGE, { isRecording });
  };

  const sendSupportAnnotation = (annotation: any) => {
    socketRef.current?.emit(SOCKET_EVENTS.SUPPORT_ANNOTATION_CREATE, { annotation });
  };

  const clearSupportAnnotations = () => {
    window.dispatchEvent(new CustomEvent('musica:annotations_clear'));
    socketRef.current?.emit(SOCKET_EVENTS.SUPPORT_ANNOTATIONS_CLEAR, {});
  };

  const requestSfuToken = () => {
    socketRef.current?.emit(SOCKET_EVENTS.SFU_TOKEN_REQUEST, {});
  };

  return {
    startScreenShare,
    stopScreenShare,
    startAudioOnlyShare,
    startDeviceAudioFile,
    startDeviceSystemAudio,
    toggleDeviceAudioPlayPause,
    stopDeviceAudioStream,
    toggleMicrophone,
    toggleCamera,
    flipCamera,
    unlockAudio,
    setMasterVolume,
    setRemoteAudioMuted,
    switchDevice,
    setAudioQualityMode,
    requestSfuToken,
    sendChatMessage,
    sendReaction,
    toggleRaiseHand,
    toggleRoomLock,
    updateRoomSettings,
    kickUser,
    banUser,
    transferHost,
    endRoomBroadcast,
    leaveRoom,
    admitUser,
    denyUser,
    sendSupportAnnotation,
    clearSupportAnnotations,
    createClassroomPoll,
    voteClassroomPoll,
    sendWhiteboardStroke,
    clearWhiteboard,
    promotePodcastSpeaker,
    demotePodcastSpeaker,
    setPodcastRecording,
    updateNotes,
    shareFile,
    startYoutubeShare,
    stopYoutubeShare,
    syncYoutubeState,
    addToQueue,
    voteQueueItem,
    removeFromQueue,
    skipQueueTrack,
    reorderQueue,
  };
}
