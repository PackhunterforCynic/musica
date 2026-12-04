import React, { useEffect, useRef } from 'react';
import { deviceAudioStreamer } from '../../services/DeviceAudioStreamer';

interface AudioVisualizerProps {
  stream?: MediaStream | null;
  useLocalStreamer?: boolean;
  isActive?: boolean;
  barCount?: number;
  height?: number;
  className?: string;
}

/**
 * Real-time Web Audio API frequency spectrum visualizer.
 * Renders live FFT data from either the local DeviceAudioStreamer or an incoming MediaStream.
 */
export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({
  stream,
  useLocalStreamer = false,
  isActive = true,
  barCount = 28,
  height = 48,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let audioCtx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let rafId = 0;

    if (!useLocalStreamer && stream && stream.getAudioTracks().length > 0 && isActive) {
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        audioCtx = new AudioCtx();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.8;
        source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
      } catch {
        // Fallback to idle bars if AudioContext cannot bind stream
      }
    }

    const freqBuffer = new Uint8Array(64);

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      let data: Uint8Array | null = null;
      if (useLocalStreamer && isActive) {
        data = deviceAudioStreamer.getFrequencyData();
      } else if (analyser && isActive) {
        analyser.getByteFrequencyData(freqBuffer);
        data = freqBuffer;
      }

      const gap = 3;
      const barWidth = Math.max(2, (w - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let ratio = 0.08;
        if (data && data.length > 0) {
          const binIdx = Math.min(data.length - 1, Math.floor((i / barCount) * (data.length * 0.75)));
          ratio = Math.max(0.08, data[binIdx] / 255);
        }

        const barH = Math.max(4, ratio * (h - 4));
        const x = i * (barWidth + gap);
        const y = h - barH;

        const grad = ctx.createLinearGradient(0, y, 0, h);
        grad.addColorStop(0, '#22D3EE');
        grad.addColorStop(0.5, '#8B5CF6');
        grad.addColorStop(1, '#6366F1');
        ctx.fillStyle = isActive ? grad : 'rgba(148, 163, 184, 0.25)';

        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, barWidth, barH, Math.min(4, barWidth / 2));
        } else {
          ctx.rect(x, y, barWidth, barH);
        }
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
      try {
        source?.disconnect();
      } catch {}
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
    };
  }, [stream, useLocalStreamer, isActive, barCount]);

  return (
    <canvas
      ref={canvasRef}
      width={320}
      height={height}
      className={`w-full block ${className}`}
      style={{ height }}
    />
  );
};
