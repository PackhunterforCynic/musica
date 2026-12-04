import React, { useEffect, useState } from 'react';
import {
  Music,
  Monitor,
  Volume2,
  VolumeX,
  Mic,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Repeat,
  Upload,
  Trash2,
  Radio,
  Sliders,
  X,
  RefreshCw,
  Headphones,
  Camera,
  Sparkles,
  Square,
} from 'lucide-react';
import { deviceAudioStreamer, DeviceAudioSnapshot } from '../../services/DeviceAudioStreamer';
import { mediaService, DeviceOption } from '../../services/MediaService';
import { storageService } from '../../services/StorageService';
import { useRoomStore, useIsHost } from '../../store/roomStore';
import { AudioVisualizer } from './AudioVisualizer';
import { formatDuration } from '../../utils/formatters';
import { ScreenSharePreset } from '../../livekit/LiveKitManager';
import { useIsMobileUI } from '../../store/uiStore';

export type MediaStudioTab = 'audio-file' | 'system-audio' | 'screen' | 'devices';

interface DeviceAudioPanelProps {
  isOpen: boolean;
  initialTab?: MediaStudioTab;
  onClose: () => void;
  studio: any;
}

export const DeviceAudioPanel: React.FC<DeviceAudioPanelProps> = ({
  isOpen,
  initialTab = 'audio-file',
  onClose,
  studio,
}) => {
  const isMobileUI = useIsMobileUI();
  const isHost = useIsHost();
  const localParticipant = useRoomStore((s) => s.localParticipant);
  const canBroadcastAudio = isHost || Boolean(localParticipant?.permissions?.canBroadcastAudio);
  const canShareScreen = isHost || Boolean(localParticipant?.permissions?.canShare);

  const isScreenSharing = useRoomStore((s) => s.screenShareState === 'Sharing');
  const audioQualityMode = useRoomStore((s) => s.audioQualityMode);
  const masterVolume = useRoomStore((s) => s.masterVolume);
  const isRemoteAudioMuted = useRoomStore((s) => s.isRemoteAudioMuted);

  const [tab, setTab] = useState<MediaStudioTab>(initialTab);
  const [snap, setSnap] = useState<DeviceAudioSnapshot>(() => deviceAudioStreamer.getSnapshot());
  const [devices, setDevices] = useState<{
    audioInputs: DeviceOption[];
    audioOutputs: DeviceOption[];
    videoInputs: DeviceOption[];
  }>({ audioInputs: [], audioOutputs: [], videoInputs: [] });

  const prefs = storageService.getPreferences();
  const [selectedAudioIn, setSelectedAudioIn] = useState(prefs.preferredAudioInputId);
  const [selectedAudioOut, setSelectedAudioOut] = useState(prefs.preferredAudioOutputId);
  const [selectedVideoIn, setSelectedVideoIn] = useState(prefs.preferredVideoInputId);

  // Screen Share configuration
  const [sharePreset, setSharePreset] = useState<ScreenSharePreset>('1080p30');
  const [shareSystemAudio, setShareSystemAudio] = useState(true);
  const [shareMicAudio, setShareMicAudio] = useState(false);

  const capabilities = mediaService.checkCapabilities();

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    return deviceAudioStreamer.subscribe(setSnap);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    mediaService.getAvailableDevices().then(setDevices);
  }, [isOpen]);

  if (!isOpen) return null;

  const currentTrack = snap.playlist[snap.currentIndex];

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const added = deviceAudioStreamer.addFiles(e.target.files);
      if (added.length > 0 && !snap.isStreaming && canBroadcastAudio) {
        studio.startDeviceAudioFile?.(snap.playlist.length);
      }
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-end lg:items-center justify-center p-0 lg:p-4">
      <div
        className={`w-full ${
          isMobileUI ? 'max-h-[88vh] rounded-t-3xl' : 'max-w-2xl max-h-[88vh] rounded-3xl'
        } bg-[#101627] border border-white/12 shadow-2xl flex flex-col overflow-hidden`}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between bg-[#0B1020] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-violet-600 to-cyan-500 flex items-center justify-center text-white shadow-md">
              <Radio className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">Device Audio & Screen Studio</h3>
              <p className="text-[11px] text-slate-400">
                Stream local audio, system sound, screen share & hardware controls
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            aria-label="Close media studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 py-2.5 border-b border-white/8 bg-[#0D1322] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <button
            onClick={() => setTab('audio-file')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all ${
              tab === 'audio-file'
                ? 'bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            <Music className="w-3.5 h-3.5" />
            <span>Device Audio Files</span>
          </button>

          <button
            onClick={() => setTab('system-audio')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all ${
              tab === 'system-audio'
                ? 'bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>System / Tab Audio</span>
          </button>

          <button
            onClick={() => setTab('screen')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all ${
              tab === 'screen'
                ? 'bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Screen Share</span>
          </button>

          <button
            onClick={() => setTab('devices')}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all ${
              tab === 'devices'
                ? 'bg-violet-600 text-white shadow-md'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Devices & Output</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* TAB 1: LOCAL DEVICE AUDIO FILE STREAMER (Works on Mobile & Desktop) */}
          {tab === 'audio-file' && (
            <div className="space-y-4">
              {!canBroadcastAudio && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                  Audience mode: Ask the host to promote you to Speaker/DJ to stream device audio to the room.
                </div>
              )}

              {/* Live Player & Visualizer Card */}
              <div className="p-4 rounded-2xl bg-[#0B1020] border border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          snap.isStreaming && snap.isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                        }`}
                      />
                      <span>{snap.isStreaming ? 'Live Device Broadcast' : 'Device Audio Deck'}</span>
                    </div>
                    <h4 className="text-sm font-bold text-white truncate mt-0.5">
                      {currentTrack ? currentTrack.name : 'Select an audio file from your phone or computer'}
                    </h4>
                    {currentTrack && (
                      <p className="text-xs text-slate-400 truncate">
                        {currentTrack.artist} • {currentTrack.sizeLabel}
                      </p>
                    )}
                  </div>

                  {snap.isStreaming && (
                    <button
                      onClick={() => studio.stopDeviceAudioStream?.()}
                      className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/30 text-xs font-bold flex items-center gap-1 shrink-0 transition-all"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  )}
                </div>

                {/* Live Spectrum Visualizer */}
                <div className="rounded-xl bg-[#13192B] border border-white/5 p-2">
                  <AudioVisualizer useLocalStreamer={true} isActive={snap.isStreaming && snap.isPlaying} height={44} />
                </div>

                {/* Scrubber */}
                {currentTrack && (
                  <div className="space-y-1">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, snap.duration || 1)}
                      step={0.5}
                      value={snap.currentTime}
                      onChange={(e) => deviceAudioStreamer.seek(Number(e.target.value))}
                      className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-violet-500"
                    />
                    <div className="flex justify-between text-[11px] font-mono text-slate-400">
                      <span>{formatDuration(Math.floor(snap.currentTime))}</span>
                      <span>{formatDuration(Math.floor(snap.duration))}</span>
                    </div>
                  </div>
                )}

                {/* Playback Transport */}
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      disabled={snap.currentIndex <= 0}
                      onClick={() => studio.startDeviceAudioFile?.(snap.currentIndex - 1)}
                      className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 disabled:opacity-40"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      disabled={!canBroadcastAudio || snap.playlist.length === 0}
                      onClick={() => {
                        if (snap.isStreaming && snap.sourceType !== 'system') {
                          studio.toggleDeviceAudioPlayPause?.();
                        } else {
                          studio.startDeviceAudioFile?.(Math.max(0, snap.currentIndex));
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg"
                    >
                      {snap.isStreaming && snap.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{snap.isStreaming && snap.isPlaying ? 'Pause' : 'Stream Live'}</span>
                    </button>
                    <button
                      disabled={snap.currentIndex >= snap.playlist.length - 1}
                      onClick={() => studio.startDeviceAudioFile?.(snap.currentIndex + 1)}
                      className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 disabled:opacity-40"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    onClick={() => deviceAudioStreamer.setLoop(!snap.loop)}
                    className={`p-2 rounded-xl border text-xs font-bold flex items-center gap-1 transition-all ${
                      snap.loop
                        ? 'bg-violet-600/20 border-violet-500/40 text-violet-300'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    }`}
                    title="Loop track"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Mix Controls: Track Gain, Mic Mix-in, Local Monitor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#0B1020] border border-white/8 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300">Stream Volume</span>
                    <span className="font-mono text-violet-300">{Math.round(snap.fileVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={snap.fileVolume}
                    onChange={(e) => deviceAudioStreamer.setFileVolume(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-400"
                  />
                  <label className="flex items-center justify-between pt-1 text-xs text-slate-400 cursor-pointer">
                    <span>Monitor locally on my speakers</span>
                    <input
                      type="checkbox"
                      checked={snap.monitorLocally}
                      onChange={(e) => deviceAudioStreamer.setMonitorLocally(e.target.checked)}
                      className="accent-violet-500 w-4 h-4"
                    />
                  </label>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#0B1020] border border-white/8 space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold text-slate-300 cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Mix Mic Over Music (Talkover)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={snap.micMixEnabled}
                      onChange={(e) => deviceAudioStreamer.setMicMixEnabled(e.target.checked, selectedAudioIn)}
                      className="accent-emerald-500 w-4 h-4"
                    />
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={!snap.micMixEnabled}
                    value={snap.micGain}
                    onChange={(e) => deviceAudioStreamer.setMicGain(Number(e.target.value))}
                    className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-400 disabled:opacity-40"
                  />
                </div>
              </div>

              {/* Add Files + Playlist */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Audio Playlist ({snap.playlist.length})
                  </span>
                  <label className="px-3 py-1.5 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-violet-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Add Audio Files</span>
                    <input
                      type="file"
                      accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
                      multiple
                      onChange={handleFilePick}
                      className="hidden"
                    />
                  </label>
                </div>

                {snap.playlist.length > 0 && (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {snap.playlist.map((item, idx) => {
                      const active = idx === snap.currentIndex;
                      return (
                        <div
                          key={item.id}
                          onClick={() => canBroadcastAudio && studio.startDeviceAudioFile?.(idx)}
                          className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                            active
                              ? 'bg-violet-600/20 border-violet-500/40 text-white'
                              : 'bg-[#0B1020] border-white/6 text-slate-300 hover:border-white/15'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold truncate">{item.name}</div>
                            <div className="text-[10px] text-slate-400">{item.artist} • {item.sizeLabel}</div>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deviceAudioStreamer.removePlaylistItem(idx);
                            }}
                            className="p-1.5 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: SYSTEM / BROWSER TAB AUDIO STREAMING */}
          {tab === 'system-audio' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#0B1020] border border-white/10 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
                    <Headphones className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Stream System or App Audio</h4>
                    <p className="text-xs text-slate-400 leading-relaxed mt-0.5">
                      Broadcast audio directly from Spotify Web, YouTube, DAWs, or any tab/system source in crisp stereo Opus without sending full-screen video.
                    </p>
                  </div>
                </div>

                {/* Quality Mode Selector */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => studio.setAudioQualityMode?.('music')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      audioQualityMode === 'music'
                        ? 'bg-violet-600/20 border-violet-500 text-white'
                        : 'bg-[#13192B] border-white/8 text-slate-400'
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Studio Music (Hi-Fi)</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      48kHz Stereo • AEC & Noise Gate OFF for full dynamic music
                    </p>
                  </button>

                  <button
                    onClick={() => studio.setAudioQualityMode?.('voice')}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      audioQualityMode === 'voice'
                        ? 'bg-violet-600/20 border-violet-500 text-white'
                        : 'bg-[#13192B] border-white/8 text-slate-400'
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Voice & Podcast</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      Echo Cancellation, Auto Gain & Noise Suppression ON
                    </p>
                  </button>
                </div>

                {!capabilities.supportsDisplayMedia && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                    Your current mobile browser blocks system audio capture (`getDisplayMedia`). Use the <strong>Device Audio Files</strong> tab to stream music files directly from your device!
                  </div>
                )}

                <div className="flex items-center gap-2 pt-2">
                  {snap.isStreaming && snap.sourceType === 'system' ? (
                    <button
                      onClick={() => studio.stopDeviceAudioStream?.()}
                      className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span>Stop System Audio Broadcast</span>
                    </button>
                  ) : (
                    <button
                      disabled={!canBroadcastAudio || !capabilities.supportsDisplayMedia}
                      onClick={() => studio.startDeviceSystemAudio?.(audioQualityMode)}
                      className="w-full py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg"
                    >
                      <Radio className="w-4 h-4" />
                      <span>Capture & Stream System/Tab Audio</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: SCREEN SHARE */}
          {tab === 'screen' && (
            <div className="space-y-4">
              {!canShareScreen && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                  Only Host, Co-Host, DJ, or Teacher can share screen in this room type.
                </div>
              )}

              {!capabilities.supportsDisplayMedia && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 leading-relaxed">
                  Screen capture (`getDisplayMedia`) is restricted by this mobile browser/WebView. On Android Chrome or Desktop browsers you can share your screen; on iOS/WebView you can share your Camera (front/back) or stream Device Audio Files!
                </div>
              )}

              <div className="p-4 rounded-2xl bg-[#0B1020] border border-white/10 space-y-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Stream Resolution & Frame Rate
                  </span>
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    {(
                      [
                        { id: '720p30', label: '720p 30fps', desc: 'Mobile / Saver' },
                        { id: '1080p30', label: '1080p 30fps', desc: 'Balanced HD' },
                        { id: '1080p60', label: '1080p 60fps', desc: 'Ultra Smooth' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setSharePreset(p.id)}
                        className={`p-2.5 rounded-xl border text-center transition-all ${
                          sharePreset === p.id
                            ? 'bg-cyan-500/20 border-cyan-400 text-white'
                            : 'bg-[#13192B] border-white/8 text-slate-400'
                        }`}
                      >
                        <div className="text-xs font-bold">{p.label}</div>
                        <div className="text-[10px] text-slate-400">{p.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between p-3 rounded-xl bg-[#13192B] border border-white/6 text-xs font-semibold text-slate-200 cursor-pointer">
                    <span>Include System / Tab Audio</span>
                    <input
                      type="checkbox"
                      checked={shareSystemAudio}
                      onChange={(e) => setShareSystemAudio(e.target.checked)}
                      className="accent-cyan-400 w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-xl bg-[#13192B] border border-white/6 text-xs font-semibold text-slate-200 cursor-pointer">
                    <span>Enable Live Microphone Commentary</span>
                    <input
                      type="checkbox"
                      checked={shareMicAudio}
                      onChange={(e) => setShareMicAudio(e.target.checked)}
                      className="accent-emerald-400 w-4 h-4"
                    />
                  </label>
                </div>

                {isScreenSharing ? (
                  <button
                    onClick={() => {
                      studio.stopScreenShare?.();
                      onClose();
                    }}
                    className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <Square className="w-4 h-4 fill-current" />
                    <span>Stop Screen Share</span>
                  </button>
                ) : (
                  <button
                    disabled={!canShareScreen || !capabilities.supportsDisplayMedia}
                    onClick={async () => {
                      await studio.startScreenShare?.(shareSystemAudio, shareMicAudio, sharePreset);
                      onClose();
                    }}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:opacity-95 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg"
                  >
                    <Monitor className="w-4 h-4" />
                    <span>Start Screen Share ({sharePreset})</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: HARDWARE DEVICES & PLAYBACK OUTPUT */}
          {tab === 'devices' && (
            <div className="space-y-4">
              {/* Listener Master Volume */}
              <div className="p-4 rounded-2xl bg-[#0B1020] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Room Playback Volume
                  </span>
                  <button
                    onClick={() => studio.setRemoteAudioMuted?.(!isRemoteAudioMuted)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold flex items-center gap-1.5 text-slate-200"
                  >
                    {isRemoteAudioMuted ? (
                      <>
                        <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                        <span>Muted</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{Math.round(masterVolume * 100)}%</span>
                      </>
                    )}
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isRemoteAudioMuted ? 0 : masterVolume}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (isRemoteAudioMuted && val > 0) studio.setRemoteAudioMuted?.(false);
                    studio.setMasterVolume?.(val);
                  }}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-violet-500"
                />
              </div>

              {/* Input / Output Selectors */}
              <div className="p-4 rounded-2xl bg-[#0B1020] border border-white/10 space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Microphone Input</label>
                  <select
                    value={selectedAudioIn}
                    onChange={(e) => {
                      setSelectedAudioIn(e.target.value);
                      studio.switchDevice?.('audioinput', e.target.value);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#13192B] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                  >
                    <option value="default">System Default Microphone</option>
                    {devices.audioInputs.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                {capabilities.supportsAudioOutputSelection && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">Speaker / Headphones Output</label>
                    <select
                      value={selectedAudioOut}
                      onChange={(e) => {
                        setSelectedAudioOut(e.target.value);
                        studio.switchDevice?.('audiooutput', e.target.value);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#13192B] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                    >
                      <option value="default">System Default Speaker</option>
                      {devices.audioOutputs.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-300">Camera Device</label>
                    <button
                      onClick={() => studio.flipCamera?.()}
                      className="px-2.5 py-1 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 text-[11px] font-bold flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Flip Front/Rear</span>
                    </button>
                  </div>
                  <select
                    value={selectedVideoIn}
                    onChange={(e) => {
                      setSelectedVideoIn(e.target.value);
                      studio.switchDevice?.('videoinput', e.target.value);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#13192B] border border-white/10 text-xs text-white focus:outline-none focus:border-violet-500"
                  >
                    <option value="default">System Default Camera</option>
                    {devices.videoInputs.map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={async () => {
                    await mediaService.requestVideoPermissions();
                    const updated = await mediaService.getAvailableDevices();
                    setDevices(updated);
                  }}
                  className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-300 flex items-center justify-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Refresh & Grant Device Permissions</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
