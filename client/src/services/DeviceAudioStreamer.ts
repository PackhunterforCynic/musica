import { DeviceAudioStreamState } from '@musica/shared';

export interface LocalAudioTrackItem {
  id: string;
  name: string;
  artist?: string;
  sizeLabel: string;
  objectUrl: string;
  duration: number;
}

export interface DeviceAudioSnapshot {
  isStreaming: boolean;
  sourceType: 'file' | 'system' | 'mic' | 'mixed';
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  fileVolume: number;
  micGain: number;
  micMixEnabled: boolean;
  monitorLocally: boolean;
  loop: boolean;
  qualityMode: 'voice' | 'music';
  playlist: LocalAudioTrackItem[];
  currentIndex: number;
}

type SnapshotListener = (snapshot: DeviceAudioSnapshot) => void;

/**
 * Web Audio API mixing & streaming engine for Device Audio Streaming.
 * Supports:
 * 1) Local audio files (.mp3, .wav, .m4a, .ogg, .flac, .aac) on both Desktop and Mobile browsers
 * 2) System / Browser Tab audio capture via getDisplayMedia
 * 3) Microphone mix-in (DJ / narrator talkover)
 * 4) Real-time AnalyserNode spectrum data for visualizers
 */
class DeviceAudioStreamer {
  private audioCtx: AudioContext | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private analyser: AnalyserNode | null = null;
  private fileGain: GainNode | null = null;
  private micGainNode: GainNode | null = null;
  private systemGainNode: GainNode | null = null;
  private localMonitorGain: GainNode | null = null;

  private audioElement: HTMLAudioElement | null = null;
  private mediaElementSource: MediaElementAudioSourceNode | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private systemDisplayStream: MediaStream | null = null;
  private systemSource: MediaStreamAudioSourceNode | null = null;

  private listeners: Set<SnapshotListener> = new Set();
  private onEndedCallback?: () => void;

  private state: DeviceAudioSnapshot = {
    isStreaming: false,
    sourceType: 'file',
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    fileVolume: 0.9,
    micGain: 0.85,
    micMixEnabled: false,
    monitorLocally: true,
    loop: false,
    qualityMode: 'music',
    playlist: [],
    currentIndex: -1,
  };

  public subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): DeviceAudioSnapshot {
    return {
      ...this.state,
      playlist: [...this.state.playlist],
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((l) => l(snap));
  }

  private ensureAudioGraph(): AudioContext {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      this.audioCtx = new AudioCtx({ latencyHint: 'interactive' });
      this.destination = this.audioCtx.createMediaStreamDestination();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.82;

      this.fileGain = this.audioCtx.createGain();
      this.fileGain.gain.value = this.state.fileVolume;

      this.micGainNode = this.audioCtx.createGain();
      this.micGainNode.gain.value = this.state.micGain;

      this.systemGainNode = this.audioCtx.createGain();
      this.systemGainNode.gain.value = this.state.fileVolume;

      this.localMonitorGain = this.audioCtx.createGain();
      this.localMonitorGain.gain.value = this.state.monitorLocally ? 0.7 : 0;

      // Connect file & system audio to local monitor and broadcast destination
      this.fileGain.connect(this.analyser);
      this.systemGainNode.connect(this.analyser);
      this.micGainNode.connect(this.analyser);

      // Only file/system audio goes to local monitor (never feed mic back to speakers to prevent feedback)
      this.fileGain.connect(this.localMonitorGain);
      this.systemGainNode.connect(this.localMonitorGain);
      this.localMonitorGain.connect(this.audioCtx.destination);

      this.fileGain.connect(this.destination);
      this.systemGainNode.connect(this.destination);
      this.micGainNode.connect(this.destination);
    }

    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public getOutputStream(): MediaStream | null {
    return this.destination?.stream || null;
  }

  public getOutputTrack(): MediaStreamTrack | null {
    const tracks = this.destination?.stream.getAudioTracks();
    return tracks && tracks.length > 0 ? tracks[0] : null;
  }

  public getFrequencyData(): Uint8Array | null {
    if (!this.analyser) return null;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);
    return data;
  }

  /**
   * Add user-selected audio files to the device streaming playlist.
   */
  public addFiles(files: FileList | File[]): LocalAudioTrackItem[] {
    const fileArray = Array.from(files);
    const added: LocalAudioTrackItem[] = [];

    fileArray.forEach((file) => {
      const cleanName = file.name.replace(/\.[^/.]+$/, '');
      const parts = cleanName.split(' - ');
      const item: LocalAudioTrackItem = {
        id: `trk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: parts.length > 1 ? parts.slice(1).join(' - ') : cleanName,
        artist: parts.length > 1 ? parts[0] : 'Local Device',
        sizeLabel:
          file.size > 1024 * 1024
            ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
            : `${Math.max(1, Math.round(file.size / 1024))} KB`,
        objectUrl: URL.createObjectURL(file),
        duration: 0,
      };
      added.push(item);
    });

    this.state.playlist = [...this.state.playlist, ...added];
    if (this.state.currentIndex === -1 && this.state.playlist.length > 0) {
      this.state.currentIndex = 0;
    }
    this.emit();
    return added;
  }

  public removePlaylistItem(index: number): void {
    const item = this.state.playlist[index];
    if (!item) return;
    URL.revokeObjectURL(item.objectUrl);
    this.state.playlist = this.state.playlist.filter((_, idx) => idx !== index);
    if (this.state.playlist.length === 0) {
      this.state.currentIndex = -1;
      if (this.state.sourceType === 'file') {
        this.stopStream();
      }
    } else if (this.state.currentIndex >= this.state.playlist.length) {
      this.state.currentIndex = this.state.playlist.length - 1;
    }
    this.emit();
  }

  /**
   * Starts streaming a local audio file at the specified playlist index.
   */
  public async startFileStream(index?: number): Promise<MediaStreamTrack> {
    const ctx = this.ensureAudioGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const targetIdx =
      typeof index === 'number'
        ? index
        : this.state.currentIndex >= 0
        ? this.state.currentIndex
        : 0;

    const item = this.state.playlist[targetIdx];
    if (!item) {
      throw new Error('Select at least one audio file from your device first.');
    }

    // Stop active system capture if switching from system audio
    this.stopSystemDisplayStream();

    if (!this.audioElement) {
      this.audioElement = new Audio();
      this.audioElement.crossOrigin = 'anonymous';
      this.audioElement.preload = 'auto';

      this.audioElement.addEventListener('timeupdate', () => {
        if (this.audioElement) {
          this.state.currentTime = this.audioElement.currentTime || 0;
          this.state.duration = Number.isFinite(this.audioElement.duration)
            ? this.audioElement.duration
            : 0;
          this.emit();
        }
      });

      this.audioElement.addEventListener('loadedmetadata', () => {
        if (this.audioElement && Number.isFinite(this.audioElement.duration)) {
          const curItem = this.state.playlist[this.state.currentIndex];
          if (curItem) curItem.duration = this.audioElement.duration;
          this.state.duration = this.audioElement.duration;
          this.emit();
        }
      });

      this.audioElement.addEventListener('ended', () => {
        if (this.state.loop && this.audioElement) {
          this.audioElement.currentTime = 0;
          this.audioElement.play().catch(() => {});
        } else if (this.state.currentIndex + 1 < this.state.playlist.length) {
          this.startFileStream(this.state.currentIndex + 1).catch(() => {});
        } else {
          this.state.isPlaying = false;
          this.emit();
        }
      });

      this.mediaElementSource = ctx.createMediaElementSource(this.audioElement);
      this.mediaElementSource.connect(this.fileGain!);
    }

    this.state.currentIndex = targetIdx;
    this.audioElement.src = item.objectUrl;
    this.audioElement.loop = this.state.loop;
    await this.audioElement.play();

    this.state.isStreaming = true;
    this.state.sourceType = this.state.micMixEnabled ? 'mixed' : 'file';
    this.state.isPlaying = true;
    this.emit();

    const track = this.getOutputTrack();
    if (!track) {
      throw new Error('Could not initialize device audio output track.');
    }
    return track;
  }

  /**
   * Captures system / browser tab / device audio via getDisplayMedia and routes through Web Audio mixer.
   */
  public async startSystemAudioStream(
    qualityMode: 'voice' | 'music' = 'music',
    onStoppedByBrowser?: () => void
  ): Promise<MediaStreamTrack> {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      throw new Error('System audio capture is not supported in this browser. Try Device Audio File streaming.');
    }

    const ctx = this.ensureAudioGraph();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.stopFilePlaybackOnly();
    this.stopSystemDisplayStream();
    this.onEndedCallback = onStoppedByBrowser;

    const audioConstraints: MediaTrackConstraints | boolean =
      qualityMode === 'music'
        ? {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 2,
            sampleRate: 48000,
          }
        : {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          };

    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { max: 5 } },
      audio: audioConstraints,
    });

    const audioTracks = displayStream.getAudioTracks();
    if (audioTracks.length === 0) {
      displayStream.getTracks().forEach((t) => t.stop());
      throw new Error('No audio track shared. Make sure to check "Share tab/system audio" in the browser picker.');
    }

    this.systemDisplayStream = displayStream;
    const streamForNode = new MediaStream([audioTracks[0]]);
    this.systemSource = ctx.createMediaStreamSource(streamForNode);
    this.systemSource.connect(this.systemGainNode!);

    // Disable local monitoring for system audio so user doesn't hear an echo of their own system audio
    if (this.localMonitorGain) {
      this.localMonitorGain.gain.value = 0;
    }

    audioTracks[0].onended = () => {
      this.stopSystemDisplayStream();
      this.state.isStreaming = false;
      this.state.isPlaying = false;
      this.emit();
      this.onEndedCallback?.();
    };

    this.state.qualityMode = qualityMode;
    this.state.isStreaming = true;
    this.state.sourceType = this.state.micMixEnabled ? 'mixed' : 'system';
    this.state.isPlaying = true;
    this.emit();

    const outputTrack = this.getOutputTrack();
    if (!outputTrack) {
      throw new Error('Failed to create system audio output track.');
    }
    return outputTrack;
  }

  public async setMicMixEnabled(enabled: boolean, deviceId?: string): Promise<void> {
    this.state.micMixEnabled = enabled;
    if (!enabled) {
      this.stopMicMixOnly();
      if (this.state.sourceType === 'mixed') {
        this.state.sourceType = this.systemDisplayStream ? 'system' : 'file';
      }
      this.emit();
      return;
    }

    const ctx = this.ensureAudioGraph();
    this.stopMicMixOnly();

    const micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId && deviceId !== 'default' ? { exact: deviceId } : undefined,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.micStream = micStream;
    this.micSource = ctx.createMediaStreamSource(micStream);
    this.micSource.connect(this.micGainNode!);

    if (this.state.isStreaming) {
      this.state.sourceType = 'mixed';
    }
    this.emit();
  }

  public togglePlayPause(): boolean {
    if (!this.audioElement) return false;
    if (this.audioElement.paused) {
      this.audioElement.play().catch(() => {});
      this.state.isPlaying = true;
    } else {
      this.audioElement.pause();
      this.state.isPlaying = false;
    }
    this.emit();
    return this.state.isPlaying;
  }

  public seek(seconds: number): void {
    if (!this.audioElement || !Number.isFinite(seconds)) return;
    this.audioElement.currentTime = Math.max(0, Math.min(seconds, this.audioElement.duration || seconds));
    this.state.currentTime = this.audioElement.currentTime;
    this.emit();
  }

  public setFileVolume(val: number): void {
    const clamped = Math.max(0, Math.min(1, val));
    this.state.fileVolume = clamped;
    if (this.fileGain) this.fileGain.gain.value = clamped;
    if (this.systemGainNode) this.systemGainNode.gain.value = clamped;
    this.emit();
  }

  public setMicGain(val: number): void {
    const clamped = Math.max(0, Math.min(1, val));
    this.state.micGain = clamped;
    if (this.micGainNode) this.micGainNode.gain.value = clamped;
    this.emit();
  }

  public setMonitorLocally(monitor: boolean): void {
    this.state.monitorLocally = monitor;
    if (this.localMonitorGain && !this.systemDisplayStream) {
      this.localMonitorGain.gain.value = monitor ? 0.7 : 0;
    }
    this.emit();
  }

  public setLoop(loop: boolean): void {
    this.state.loop = loop;
    if (this.audioElement) this.audioElement.loop = loop;
    this.emit();
  }

  public setQualityMode(mode: 'voice' | 'music'): void {
    this.state.qualityMode = mode;
    this.emit();
  }

  public toRoomStreamState(publisherId: string, publisherName: string): DeviceAudioStreamState {
    const track = this.state.playlist[this.state.currentIndex];
    const title =
      this.state.sourceType === 'system'
        ? 'System / Tab Audio Stream'
        : track?.name || 'Live Device Audio';
    const artist =
      this.state.sourceType === 'system'
        ? `${publisherName}'s Device`
        : track?.artist || publisherName;

    return {
      isActive: this.state.isStreaming,
      sourceType: this.state.sourceType,
      title,
      artist,
      isPlaying: this.state.isPlaying,
      currentTime: this.state.currentTime,
      duration: this.state.duration,
      publisherId,
      publisherName,
      qualityMode: this.state.qualityMode,
      updatedAt: Date.now(),
    };
  }

  private stopFilePlaybackOnly(): void {
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement.removeAttribute('src');
      this.audioElement.load();
    }
  }

  private stopMicMixOnly(): void {
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {}
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  private stopSystemDisplayStream(): void {
    if (this.systemSource) {
      try {
        this.systemSource.disconnect();
      } catch {}
      this.systemSource = null;
    }
    if (this.systemDisplayStream) {
      this.systemDisplayStream.getTracks().forEach((t) => t.stop());
      this.systemDisplayStream = null;
    }
    if (this.localMonitorGain) {
      this.localMonitorGain.gain.value = this.state.monitorLocally ? 0.7 : 0;
    }
  }

  public stopStream(): void {
    this.stopFilePlaybackOnly();
    this.stopMicMixOnly();
    this.stopSystemDisplayStream();
    this.state.isStreaming = false;
    this.state.isPlaying = false;
    this.state.micMixEnabled = false;
    this.state.currentTime = 0;
    this.emit();
  }
}

export const deviceAudioStreamer = new DeviceAudioStreamer();
