import {
  Room,
  RoomEvent,
  Track,
  RemoteTrack,
  RemoteTrackPublication,
  RemoteParticipant,
  Participant as LKParticipant,
  ConnectionQuality as LKConnectionQuality,
  AudioPresets,
  LocalTrackPublication,
} from 'livekit-client';
import { useRoomStore } from '../store/roomStore';
import { notificationService } from '../services/NotificationService';
import { storageService } from '../services/StorageService';
import { mediaService } from '../services/MediaService';
import { ConnectionQuality } from '@musica/shared';

export type ScreenSharePreset = '720p30' | '1080p30' | '1080p60';

export class LiveKitManager {
  private room: Room | null = null;
  private audioElements: Map<string, HTMLMediaElement> = new Map();
  private remoteAudioTracks: Map<string, MediaStreamTrack> = new Map();
  private customAudioPub: LocalTrackPublication | null = null;
  private isConnecting: boolean = false;
  private currentToken: string | null = null;
  private statsInterval: ReturnType<typeof setInterval> | null = null;
  private lastBytesSent: number = 0;
  private lastStatsTime: number = 0;
  public lastScreenShareCancelled: boolean = false;

  public getRoom(): Room | null {
    return this.room;
  }

  public isConnected(): boolean {
    return !!this.room && this.room.state === 'connected';
  }

  /**
   * Connect to LiveKit SFU Room using access token.
   * Automatically reconnects if a new token (e.g. role upgrade) is issued.
   */
  public async connect(serverUrl: string, token: string): Promise<Room | null> {
    if (this.isConnected() && this.currentToken === token) {
      return this.room;
    }

    if (this.isConnected() && this.currentToken !== token) {
      await this.disconnect();
    }

    if (this.isConnecting) {
      return this.room;
    }

    this.isConnecting = true;

    try {
      this.cleanupAudioElements();

      const prefs = storageService.getPreferences();
      const qualityMode = useRoomStore.getState().audioQualityMode;

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        audioCaptureDefaults: {
          deviceId: prefs.preferredAudioInputId !== 'default' ? prefs.preferredAudioInputId : undefined,
          autoGainControl: qualityMode === 'voice',
          echoCancellation: qualityMode === 'voice',
          noiseSuppression: qualityMode === 'voice',
        },
        videoCaptureDefaults: {
          deviceId: prefs.preferredVideoInputId !== 'default' ? prefs.preferredVideoInputId : undefined,
          facingMode: useRoomStore.getState().cameraFacingMode,
          resolution: { width: 1280, height: 720, frameRate: 30 },
        },
        publishDefaults: {
          audioPreset:
            qualityMode === 'music' ? AudioPresets.musicHighQualityStereo : AudioPresets.speech,
          dtx: qualityMode === 'voice',
          red: true,
          screenShareEncoding: {
            maxBitrate: 3_500_000,
            maxFramerate: 30,
          },
        },
      });

      this.room = room;
      this.currentToken = token;
      this.bindRoomEvents(room);

      await room.connect(serverUrl, token);

      if (prefs.preferredAudioOutputId && prefs.preferredAudioOutputId !== 'default') {
        room.switchActiveDevice('audiooutput', prefs.preferredAudioOutputId).catch(() => {});
      }

      useRoomStore.getState().setLiveKitConnected(true);
      useRoomStore.getState().setLiveKitToken(token);
      useRoomStore.getState().setCanPlaybackAudio(room.canPlaybackAudio);
      this.startTelemetryPolling();

      notificationService.showToast('🚀 LiveKit SFU Real-Time Media Connected', 'success', 'LiveKit 2.0');
      return room;
    } catch (err: any) {
      console.warn('[LiveKitManager] Failed to connect to LiveKit SFU:', err);
      useRoomStore.getState().setLiveKitConnected(false);
      notificationService.showToast(
        'LiveKit media server offline or using WebRTC fallback mode.',
        'warning',
        'Media Transport'
      );
      return null;
    } finally {
      this.isConnecting = false;
    }
  }

  private syncRemoteAudioStream(): void {
    const tracks = Array.from(this.remoteAudioTracks.values()).filter((t) => t.readyState === 'live');
    useRoomStore.getState().setRemoteAudioStream(tracks.length > 0 ? new MediaStream(tracks) : null);
  }

  /**
   * Bind LiveKit Room life-cycle and track subscription events
   */
  private bindRoomEvents(room: Room): void {
    room.on(RoomEvent.Connected, () => {
      useRoomStore.getState().setLiveKitConnected(true);
      useRoomStore.getState().setCanPlaybackAudio(room.canPlaybackAudio);
    });

    room.on(RoomEvent.Disconnected, () => {
      useRoomStore.getState().setLiveKitConnected(false);
      useRoomStore.getState().setRemoteAudioStream(null);
      this.cleanupAudioElements();
      this.stopTelemetryPolling();
    });

    room.on(RoomEvent.Reconnecting, () => {
      notificationService.showToast('Reconnecting media streams...', 'warning', 'LiveKit SFU');
    });

    room.on(RoomEvent.Reconnected, () => {
      notificationService.showToast('Media streams reconnected!', 'success', 'LiveKit SFU');
    });

    room.on(RoomEvent.AudioPlaybackStatusChanged, () => {
      useRoomStore.getState().setCanPlaybackAudio(room.canPlaybackAudio);
    });

    room.on(
      RoomEvent.TrackSubscribed,
      (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        if (track.kind === Track.Kind.Audio) {
          const trackId = track.sid || track.mediaStreamTrack.id;
          const audioElement = track.attach();
          audioElement.id = `lk-audio-${trackId}`;
          audioElement.style.display = 'none';

          const { masterVolume, isRemoteAudioMuted } = useRoomStore.getState();
          audioElement.volume = isRemoteAudioMuted ? 0 : masterVolume;
          audioElement.muted = isRemoteAudioMuted;

          const prefs = storageService.getPreferences();
          if (prefs.preferredAudioOutputId && prefs.preferredAudioOutputId !== 'default') {
            mediaService.setAudioOutput(audioElement, prefs.preferredAudioOutputId).catch(() => {});
          }

          document.body.appendChild(audioElement);
          this.audioElements.set(trackId, audioElement);
          this.remoteAudioTracks.set(trackId, track.mediaStreamTrack);
          this.syncRemoteAudioStream();

          useRoomStore.getState().updateParticipant(participant.identity, { hasMic: !publication.isMuted });

          audioElement.play().catch(() => {
            useRoomStore.getState().setCanPlaybackAudio(false);
          });
        }

        if (
          track.kind === Track.Kind.Video &&
          (track.source === Track.Source.ScreenShare || publication.source === Track.Source.ScreenShare)
        ) {
          const mediaStream = new MediaStream([track.mediaStreamTrack]);
          useRoomStore.getState().setRemoteMediaStream(mediaStream);
          useRoomStore.getState().setRemoteScreenTrack(track);
          useRoomStore.getState().setScreenShareState('Sharing');
          useRoomStore.getState().setSharerInfo(participant.identity, participant.name || 'Broadcaster');
          notificationService.showToast(`📺 Receiving screen share from ${participant.name || 'host'}`, 'info');
        }

        if (
          track.kind === Track.Kind.Video &&
          (track.source === Track.Source.Camera || publication.source === Track.Source.Camera)
        ) {
          const mediaStream = new MediaStream([track.mediaStreamTrack]);
          useRoomStore.getState().setRemoteCameraStream(participant.identity, mediaStream);
          useRoomStore.getState().updateParticipant(participant.identity, { hasCamera: true });
        }
      }
    );

    room.on(
      RoomEvent.TrackUnsubscribed,
      (track: RemoteTrack, publication: RemoteTrackPublication, participant: RemoteParticipant) => {
        const trackId = track.sid || track.mediaStreamTrack.id;
        if (this.audioElements.has(trackId)) {
          const el = this.audioElements.get(trackId);
          el?.remove();
          this.audioElements.delete(trackId);
        }
        if (this.remoteAudioTracks.has(trackId)) {
          this.remoteAudioTracks.delete(trackId);
          this.syncRemoteAudioStream();
        }
        track.detach().forEach((el) => el.remove());

        if (track.kind === Track.Kind.Audio) {
          useRoomStore.getState().updateParticipant(participant.identity, { hasMic: false });
        }

        if (
          track.kind === Track.Kind.Video &&
          (track.source === Track.Source.ScreenShare || publication.source === Track.Source.ScreenShare)
        ) {
          useRoomStore.getState().setRemoteScreenTrack(null);
          useRoomStore.getState().setRemoteMediaStream(null);
          useRoomStore.getState().setScreenShareState('Idle');
          useRoomStore.getState().setSharerInfo(null, null);
          notificationService.showToast('Screen share ended.', 'info');
        }

        if (
          track.kind === Track.Kind.Video &&
          (track.source === Track.Source.Camera || publication.source === Track.Source.Camera)
        ) {
          useRoomStore.getState().setRemoteCameraStream(participant.identity, null);
          useRoomStore.getState().updateParticipant(participant.identity, { hasCamera: false });
        }
      }
    );

    room.on(RoomEvent.TrackMuted, (publication, participant) => {
      if (publication.source === Track.Source.Microphone) {
        useRoomStore.getState().updateParticipant(participant.identity, { hasMic: false });
      }
    });

    room.on(RoomEvent.TrackUnmuted, (publication, participant) => {
      if (publication.source === Track.Source.Microphone) {
        useRoomStore.getState().updateParticipant(participant.identity, { hasMic: true });
      }
    });

    room.on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
      useRoomStore.getState().setRemoteCameraStream(participant.identity, null);
      if (useRoomStore.getState().sharerId === participant.identity) {
        useRoomStore.getState().setRemoteScreenTrack(null);
        useRoomStore.getState().setRemoteMediaStream(null);
        useRoomStore.getState().setScreenShareState('Idle');
        useRoomStore.getState().setSharerInfo(null, null);
      }
    });

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers: LKParticipant[]) => {
      const activeIds = speakers.map((s) => s.identity);
      useRoomStore.getState().setActiveSpeakerIds(activeIds);

      const currentParticipants = useRoomStore.getState().participants;
      currentParticipants.forEach((p) => {
        const isSpeaking = activeIds.includes(p.id);
        if (isSpeaking && p.presence !== 'Speaking') {
          useRoomStore.getState().updateParticipant(p.id, { presence: 'Speaking' });
        } else if (!isSpeaking && p.presence === 'Speaking') {
          useRoomStore.getState().updateParticipant(p.id, { presence: 'Joined' });
        }
      });
    });

    room.on(RoomEvent.ConnectionQualityChanged, (quality: LKConnectionQuality, participant: LKParticipant) => {
      if (participant === room.localParticipant) {
        let mappedQuality: ConnectionQuality = 'Good';
        if (quality === LKConnectionQuality.Excellent) mappedQuality = 'Excellent';
        else if (quality === LKConnectionQuality.Good) mappedQuality = 'Good';
        else if (quality === LKConnectionQuality.Poor) mappedQuality = 'Poor';
        else if (quality === LKConnectionQuality.Lost) mappedQuality = 'Disconnected';

        useRoomStore.getState().setConnectionQuality(mappedQuality);
      }
    });

    room.on(RoomEvent.LocalTrackPublished, (publication) => {
      if (publication.track?.source === Track.Source.Microphone) {
        useRoomStore.getState().setIsMicMuted(false);
      }
      if (publication.track?.source === Track.Source.Camera) {
        useRoomStore.getState().setIsCameraEnabled(true);
        if (publication.track.mediaStreamTrack) {
          useRoomStore.getState().setLocalCameraStream(new MediaStream([publication.track.mediaStreamTrack]));
        }
      }
      if (publication.track?.source === Track.Source.ScreenShare) {
        useRoomStore.getState().setIsScreenSharing(true);
        useRoomStore.getState().setScreenShareState('Sharing');
        if (publication.track.mediaStreamTrack) {
          useRoomStore.getState().setLocalShareStream(new MediaStream([publication.track.mediaStreamTrack]));
        }
      }
    });

    room.on(RoomEvent.LocalTrackUnpublished, (publication) => {
      if (publication.track?.source === Track.Source.Microphone) {
        useRoomStore.getState().setIsMicMuted(true);
      }
      if (publication.track?.source === Track.Source.Camera) {
        useRoomStore.getState().setIsCameraEnabled(false);
        useRoomStore.getState().setLocalCameraStream(null);
      }
      if (publication.track?.source === Track.Source.ScreenShare) {
        useRoomStore.getState().setIsScreenSharing(false);
        useRoomStore.getState().setScreenShareState('Idle');
        useRoomStore.getState().setLocalShareStream(null);
      }
    });
  }

  public async unlockAudioPlayback(): Promise<boolean> {
    if (!this.room) return true;
    try {
      await this.room.startAudio();
      this.audioElements.forEach((el) => {
        el.play().catch(() => {});
      });
      useRoomStore.getState().setCanPlaybackAudio(this.room.canPlaybackAudio);
      return this.room.canPlaybackAudio;
    } catch {
      return false;
    }
  }

  public setMasterVolume(volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    useRoomStore.getState().setMasterVolume(clamped);
    const muted = useRoomStore.getState().isRemoteAudioMuted;
    this.audioElements.forEach((el) => {
      el.volume = muted ? 0 : clamped;
    });
  }

  public setRemoteAudioMuted(muted: boolean): void {
    useRoomStore.getState().setIsRemoteAudioMuted(muted);
    const vol = useRoomStore.getState().masterVolume;
    this.audioElements.forEach((el) => {
      el.muted = muted;
      el.volume = muted ? 0 : vol;
    });
  }

  public async switchDevice(kind: MediaDeviceKind, deviceId: string): Promise<void> {
    if (kind === 'audioinput') {
      storageService.savePreferences({ preferredAudioInputId: deviceId });
    } else if (kind === 'audiooutput') {
      storageService.savePreferences({ preferredAudioOutputId: deviceId });
      for (const el of this.audioElements.values()) {
        await mediaService.setAudioOutput(el, deviceId);
      }
    } else if (kind === 'videoinput') {
      storageService.savePreferences({ preferredVideoInputId: deviceId });
    }

    if (this.room && this.room.state === 'connected') {
      try {
        await this.room.switchActiveDevice(kind, deviceId);
      } catch (err: any) {
        console.warn(`[LiveKitManager] switchActiveDevice(${kind}) warning:`, err?.message);
      }
    }
  }

  public async flipCamera(): Promise<void> {
    const nextFacing = useRoomStore.getState().cameraFacingMode === 'user' ? 'environment' : 'user';
    useRoomStore.getState().setCameraFacingMode(nextFacing);

    if (this.room && this.room.state === 'connected' && this.room.localParticipant.isCameraEnabled) {
      try {
        await this.room.localParticipant.setCameraEnabled(false);
        await this.room.localParticipant.setCameraEnabled(true, {
          facingMode: nextFacing,
          resolution: { width: 1280, height: 720, frameRate: 30 },
        });
        const pub = this.room.localParticipant.getTrackPublication(Track.Source.Camera);
        if (pub?.track?.mediaStreamTrack) {
          useRoomStore.getState().setLocalCameraStream(new MediaStream([pub.track.mediaStreamTrack]));
        }
      } catch (err: any) {
        notificationService.showToast('Could not flip camera: ' + err.message, 'warning');
      }
    } else if (useRoomStore.getState().isCameraEnabled) {
      const oldStream = useRoomStore.getState().localCameraStream;
      oldStream?.getTracks().forEach((t) => t.stop());
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: nextFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        useRoomStore.getState().setLocalCameraStream(stream);
      } catch (err: any) {
        notificationService.showToast('Camera flip failed: ' + err.message, 'warning');
      }
    }
  }

  public async setAudioQualityMode(mode: 'voice' | 'music'): Promise<void> {
    useRoomStore.getState().setAudioQualityMode(mode);
    if (this.room && this.room.state === 'connected' && this.room.localParticipant.isMicrophoneEnabled) {
      try {
        await this.room.localParticipant.setMicrophoneEnabled(false);
        await this.room.localParticipant.setMicrophoneEnabled(
          true,
          {
            autoGainControl: mode === 'voice',
            echoCancellation: mode === 'voice',
            noiseSuppression: mode === 'voice',
          },
          {
            audioPreset: mode === 'music' ? AudioPresets.musicHighQualityStereo : AudioPresets.speech,
            dtx: mode === 'voice',
          }
        );
      } catch (err) {
        console.warn('[LiveKitManager] Could not re-configure mic quality mode:', err);
      }
    }
  }

  /**
   * Publishes a custom MediaStreamTrack (e.g., Web Audio DeviceAudioStreamer mix) to LiveKit SFU.
   */
  public async publishCustomAudioTrack(
    mediaStreamTrack: MediaStreamTrack,
    qualityMode: 'voice' | 'music' = 'music'
  ): Promise<boolean> {
    if (!this.room || this.room.state !== 'connected') {
      return false;
    }

    await this.unpublishCustomAudioTrack();

    try {
      const pub = await this.room.localParticipant.publishTrack(mediaStreamTrack, {
        name: 'device-audio-stream',
        source: Track.Source.ScreenShareAudio,
        audioPreset: qualityMode === 'music' ? AudioPresets.musicHighQualityStereo : AudioPresets.speech,
        dtx: false,
        red: true,
      });
      this.customAudioPub = pub;
      useRoomStore.getState().setLocalAudioStream(new MediaStream([mediaStreamTrack]));
      return true;
    } catch (err: any) {
      console.error('[LiveKitManager] publishCustomAudioTrack error:', err);
      notificationService.showToast('Audio stream publish failed: ' + err.message, 'error');
      return false;
    }
  }

  public async unpublishCustomAudioTrack(): Promise<void> {
    if (this.room && this.customAudioPub?.track) {
      try {
        await this.room.localParticipant.unpublishTrack(this.customAudioPub.track, false);
      } catch {}
    }
    this.customAudioPub = null;
    useRoomStore.getState().setLocalAudioStream(null);
  }

  /**
   * Toggle local participant microphone
   */
  public async toggleMicrophone(): Promise<boolean> {
    if (!this.room || this.room.state !== 'connected') {
      console.warn('[LiveKitManager] Cannot toggle microphone: not connected to LiveKit room.');
      return false;
    }

    try {
      const current = this.room.localParticipant.isMicrophoneEnabled;
      const target = !current;
      const mode = useRoomStore.getState().audioQualityMode;
      await this.room.localParticipant.setMicrophoneEnabled(
        target,
        {
          autoGainControl: mode === 'voice',
          echoCancellation: mode === 'voice',
          noiseSuppression: mode === 'voice',
        },
        {
          audioPreset: mode === 'music' ? AudioPresets.musicHighQualityStereo : AudioPresets.speech,
          dtx: mode === 'voice',
        }
      );
      useRoomStore.getState().setIsMicMuted(!target);
      notificationService.showToast(target ? '🎙️ Microphone Unmuted' : '🔇 Microphone Muted', 'info');
      return target;
    } catch (err: any) {
      console.error('[LiveKitManager] Failed to toggle microphone:', err);
      notificationService.showToast('Microphone access error: ' + err.message, 'error');
      return false;
    }
  }

  public async setMicrophoneEnabled(enabled: boolean): Promise<boolean> {
    if (!this.room || this.room.state !== 'connected') return false;
    try {
      await this.room.localParticipant.setMicrophoneEnabled(enabled);
      useRoomStore.getState().setIsMicMuted(!enabled);
      return enabled;
    } catch (err: any) {
      console.error('[LiveKitManager] setMicrophoneEnabled error:', err);
      return false;
    }
  }

  /**
   * Toggle local participant camera
   */
  public async toggleCamera(): Promise<boolean> {
    const facingMode = useRoomStore.getState().cameraFacingMode;
    if (!this.room || this.room.state !== 'connected') {
      try {
        const isEnabled = useRoomStore.getState().isCameraEnabled;
        if (!isEnabled) {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          });
          useRoomStore.getState().setLocalCameraStream(stream);
          useRoomStore.getState().setIsCameraEnabled(true);
          notificationService.showToast('📹 Camera Started', 'info');
          return true;
        } else {
          const stream = useRoomStore.getState().localCameraStream;
          stream?.getTracks().forEach((t) => t.stop());
          useRoomStore.getState().setLocalCameraStream(null);
          useRoomStore.getState().setIsCameraEnabled(false);
          notificationService.showToast('📷 Camera Stopped', 'info');
          return false;
        }
      } catch {
        notificationService.showToast('Camera access denied or unavailable', 'warning');
        return false;
      }
    }

    try {
      const current = this.room.localParticipant.isCameraEnabled;
      const target = !current;
      await this.room.localParticipant.setCameraEnabled(target, {
        facingMode,
        resolution: { width: 1280, height: 720, frameRate: 30 },
      });
      useRoomStore.getState().setIsCameraEnabled(target);
      const pub = this.room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (pub && pub.track?.mediaStreamTrack) {
        useRoomStore.getState().setLocalCameraStream(new MediaStream([pub.track.mediaStreamTrack]));
      } else {
        useRoomStore.getState().setLocalCameraStream(null);
      }
      notificationService.showToast(target ? '📹 Camera Started' : '📷 Camera Stopped', 'info');
      return target;
    } catch (err: any) {
      console.error('[LiveKitManager] Failed to toggle camera:', err);
      notificationService.showToast('Camera access error: ' + err.message, 'error');
      return false;
    }
  }

  public async setCameraEnabled(enabled: boolean): Promise<boolean> {
    if (!this.room || this.room.state !== 'connected') return false;
    try {
      await this.room.localParticipant.setCameraEnabled(enabled);
      useRoomStore.getState().setIsCameraEnabled(enabled);
      return enabled;
    } catch {
      return false;
    }
  }

  /**
   * Start LiveKit screen sharing with resolution presets and system audio capture
   */
  public async startScreenShare(
    includeAudio: boolean = true,
    preset: ScreenSharePreset = '1080p30'
  ): Promise<boolean> {
    this.lastScreenShareCancelled = false;
    if (!this.room || this.room.state !== 'connected') {
      return false;
    }

    const resolutionMap: Record<ScreenSharePreset, { width: number; height: number; frameRate: number; maxBitrate: number }> = {
      '720p30': { width: 1280, height: 720, frameRate: 30, maxBitrate: 1_800_000 },
      '1080p30': { width: 1920, height: 1080, frameRate: 30, maxBitrate: 3_500_000 },
      '1080p60': { width: 1920, height: 1080, frameRate: 60, maxBitrate: 6_000_000 },
    };
    const cfg = resolutionMap[preset];

    try {
      useRoomStore.getState().setScreenShareState('Preparing');
      await this.room.localParticipant.setScreenShareEnabled(
        true,
        {
          audio: includeAudio,
          resolution: { width: cfg.width, height: cfg.height, frameRate: cfg.frameRate },
          systemAudio: includeAudio ? 'include' : 'exclude',
          selfBrowserSurface: 'include',
        },
        {
          screenShareEncoding: {
            maxBitrate: cfg.maxBitrate,
            maxFramerate: cfg.frameRate,
          },
          audioPreset: AudioPresets.musicHighQualityStereo,
        }
      );

      const pub = this.room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
      if (pub && pub.track?.mediaStreamTrack) {
        const stream = new MediaStream([pub.track.mediaStreamTrack]);
        useRoomStore.getState().setLocalShareStream(stream);
      }

      useRoomStore.getState().setIsScreenSharing(true);
      useRoomStore.getState().setScreenShareState('Sharing');
      notificationService.showToast('🖥️ Screen broadcast started via LiveKit SFU', 'success');
      return true;
    } catch (err: any) {
      useRoomStore.getState().setScreenShareState('Idle');
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'AbortError' || /cancel|denied|permission/i.test(err?.message || '')) {
        this.lastScreenShareCancelled = true;
      }
      notificationService.showToast('Screen sharing cancelled or unavailable: ' + (err?.message || 'Permission denied'), 'warning');
      return false;
    }
  }

  public async stopScreenShare(): Promise<void> {
    if (!this.room) return;
    try {
      await this.room.localParticipant.setScreenShareEnabled(false);
      useRoomStore.getState().setIsScreenSharing(false);
      useRoomStore.getState().setScreenShareState('Idle');
      useRoomStore.getState().setLocalShareStream(null);
      notificationService.showToast('Screen broadcast stopped', 'info');
    } catch (err: any) {
      console.error('[LiveKitManager] Stop screen share error:', err);
    }
  }

  public async startAudioOnlyBroadcast(): Promise<boolean> {
    if (!this.room || this.room.state !== 'connected') {
      return false;
    }

    try {
      const mode = useRoomStore.getState().audioQualityMode;
      await this.room.localParticipant.setMicrophoneEnabled(
        true,
        {
          autoGainControl: mode === 'voice',
          echoCancellation: mode === 'voice',
          noiseSuppression: mode === 'voice',
        },
        {
          audioPreset: mode === 'music' ? AudioPresets.musicHighQualityStereo : AudioPresets.speech,
          dtx: mode === 'voice',
        }
      );
      useRoomStore.getState().setIsMicMuted(false);

      const pub = this.room.localParticipant.getTrackPublication(Track.Source.Microphone);
      if (pub && pub.track?.mediaStreamTrack) {
        const stream = new MediaStream([pub.track.mediaStreamTrack]);
        useRoomStore.getState().setLocalAudioStream(stream);
      }

      notificationService.showToast('🎙️ Live Audio broadcast started via LiveKit SFU', 'success');
      return true;
    } catch (err: any) {
      notificationService.showToast('Audio broadcast failed: ' + err.message, 'error');
      return false;
    }
  }

  private startTelemetryPolling(): void {
    this.stopTelemetryPolling();
    this.statsInterval = setInterval(async () => {
      if (!this.room || this.room.state !== 'connected') return;
      try {
        const screenPub = this.room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
        const camPub = this.room.localParticipant.getTrackPublication(Track.Source.Camera);
        const audioPub = this.customAudioPub || this.room.localParticipant.getTrackPublication(Track.Source.Microphone);
        const tracked = screenPub?.track || camPub?.track || audioPub?.track;

        if (tracked && typeof (tracked as any).getRTCStatsReport === 'function') {
          const report: RTCStatsReport = await (tracked as any).getRTCStatsReport();
          let fps = 0;
          let resolution = '—';
          let bytesSent = 0;
          let rttMs = 0;

          report.forEach((stat: any) => {
            if (stat.type === 'outbound-rtp') {
              bytesSent += stat.bytesSent || 0;
              if (stat.framesPerSecond) fps = Math.round(stat.framesPerSecond);
              if (stat.frameWidth && stat.frameHeight) {
                resolution = `${stat.frameWidth} x ${stat.frameHeight}`;
              }
            }
            if (stat.type === 'remote-inbound-rtp' && stat.roundTripTime) {
              rttMs = Math.round(stat.roundTripTime * 1000);
            }
          });

          const now = Date.now();
          let mbps = '0.0';
          if (this.lastStatsTime > 0 && bytesSent >= this.lastBytesSent) {
            const deltaSec = (now - this.lastStatsTime) / 1000;
            if (deltaSec > 0) {
              mbps = (((bytesSent - this.lastBytesSent) * 8) / deltaSec / 1_000_000).toFixed(2);
            }
          }
          this.lastBytesSent = bytesSent;
          this.lastStatsTime = now;

          useRoomStore.getState().setStreamTelemetry({
            fps,
            bitrateMbps: mbps,
            resolution,
            latencyMs: rttMs,
          });
        }
      } catch {
        // Ignore transient stats read errors
      }
    }, 3000);
  }

  private stopTelemetryPolling(): void {
    if (this.statsInterval) {
      clearInterval(this.statsInterval);
      this.statsInterval = null;
    }
    this.lastBytesSent = 0;
    this.lastStatsTime = 0;
  }

  private cleanupAudioElements(): void {
    this.audioElements.forEach((el) => {
      try {
        el.pause();
        el.srcObject = null;
        el.remove();
      } catch {}
    });
    this.audioElements.clear();
    this.remoteAudioTracks.clear();
  }

  public async disconnect(): Promise<void> {
    this.stopTelemetryPolling();
    if (this.room) {
      try {
        this.cleanupAudioElements();
        await this.room.disconnect(true);
      } catch (err: any) {
        console.warn('[LiveKitManager] Disconnect warning:', err);
      } finally {
        this.room = null;
        this.currentToken = null;
        this.customAudioPub = null;
        useRoomStore.getState().setLiveKitConnected(false);
        useRoomStore.getState().setLiveKitToken(null);
        useRoomStore.getState().setIsMicMuted(true);
        useRoomStore.getState().setIsCameraEnabled(false);
        useRoomStore.getState().setIsScreenSharing(false);
        useRoomStore.getState().setRemoteScreenTrack(null);
        useRoomStore.getState().setRemoteAudioStream(null);
        useRoomStore.getState().setLocalAudioStream(null);
      }
    }
  }
}

export const liveKitManager = new LiveKitManager();
