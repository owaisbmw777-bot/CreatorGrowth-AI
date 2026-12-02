import React, { useEffect, useRef, useState } from 'react';
import { Languages, Mic, Square, Volume2 } from 'lucide-react';
import { Button, CopyButton, Surface } from './UI';

const TARGET_LANGUAGES = [
  { code: 'ur', label: 'Urdu (اردو)' },
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'Arabic (العربية)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'es', label: 'Spanish (Español)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'tr', label: 'Turkish (Türkçe)' },
  { code: 'de', label: 'German (Deutsch)' },
  { code: 'pt', label: 'Portuguese (Português)' },
  { code: 'id', label: 'Indonesian (Bahasa)' },
];

function float32ToPcm16Base64(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const len = Math.floor(bytes.length / 2);
  const float32 = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    float32[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return float32;
}

export function LiveTranslateView() {
  const [targetLang, setTargetLang] = useState('ur');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [error, setError] = useState('');
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');

  // Use refs for audio pipeline and WebSocket callbacks to prevent stale closures
  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const stopQueuedAudio = () => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  };

  const cleanup = () => {
    stopQueuedAudio();
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setStatus('idle');
  };

  useEffect(() => {
    return () => cleanup();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const play24kPcmChunk = (base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }

    const samples = pcm16Base64ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime + 0.02, nextStartTimeRef.current);
    source.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  };

  const startLiveTranslation = async () => {
    setError('');
    setInputTranscript('');
    setOutputTranscript('');
    setStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${wsProto}//${window.location.host}/ws/live-translate?targetLang=${encodeURIComponent(targetLang)}`
      );
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            status?: string;
            inputTranscript?: string;
            outputTranscript?: string;
            audio?: string;
            interrupted?: boolean;
            error?: string;
          };

          if (msg.status === 'connected') {
            setStatus('live');
          }
          if (msg.inputTranscript) {
            setInputTranscript((prev) => `${prev}${msg.inputTranscript}`);
          }
          if (msg.outputTranscript) {
            setOutputTranscript((prev) => `${prev}${msg.outputTranscript}`);
          }
          if (msg.interrupted) {
            stopQueuedAudio();
          }
          if (msg.audio) {
            play24kPcmChunk(msg.audio);
          }
          if (msg.error) {
            setError(msg.error);
            cleanup();
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onerror = () => {
        setError('WebSocket connection error while connecting to Live Translation.');
        cleanup();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          cleanup();
        }
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      source.connect(processor);
      processor.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        const socket = wsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) return;
        const floatSamples = e.inputBuffer.getChannelData(0);
        const base64 = float32ToPcm16Base64(floatSamples);
        socket.send(JSON.stringify({ audio: base64 }));
      };
    } catch (err: any) {
      setError(err?.message || 'Microphone access or audio setup failed.');
      cleanup();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-extrabold text-ivory">
          <Languages className="h-6 w-6 text-gold-bright" />
          <span>Live Speech-to-Speech Translation</span>
        </h2>
        <p className="text-sm text-mint-muted">
          Speak in any language and get real-time translated voice playback plus dual transcripts for multilingual YouTube Shorts, Reels, and collaborations.
        </p>
      </div>

      <Surface highlight className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex-1 max-w-xs">
          <label className="mb-1.5 block text-xs font-semibold text-mint-muted">
            Translate Spoken Voice Into
          </label>
          <select
            disabled={status !== 'idle'}
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-emerald-border bg-emerald-deep px-3.5 py-2 text-sm font-semibold text-ivory disabled:opacity-50"
          >
            {TARGET_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          {status === 'live' && (
            <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Live Audio Streaming
            </span>
          )}

          {status === 'idle' ? (
            <Button onClick={startLiveTranslation}>
              <Mic className="h-4 w-4" />
              <span>Start Live Translation</span>
            </Button>
          ) : (
            <Button variant="secondary" onClick={cleanup}>
              <Square className="h-4 w-4 text-red-300" />
              <span>{status === 'connecting' ? 'Connecting...' : 'Stop Session'}</span>
            </Button>
          )}
        </div>
      </Surface>

      {error && (
        <Surface className="border-red-400/40 bg-red-500/10 py-3 text-sm font-semibold text-red-200">
          {error}
        </Surface>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Surface className="space-y-3 min-h-[200px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-mint-muted">
              <Mic className="h-4 w-4 text-gold-bright" />
              <span>Spoken Input Transcript</span>
            </h3>
            {inputTranscript && <CopyButton text={inputTranscript} />}
          </div>
          <p className="text-sm leading-relaxed text-ivory whitespace-pre-wrap">
            {inputTranscript || 'Start a live session and speak into your microphone...'}
          </p>
        </Surface>

        <Surface highlight className="space-y-3 min-h-[200px]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-gold-bright">
              <Volume2 className="h-4 w-4" />
              <span>Translated Audio &amp; Transcript ({targetLang.toUpperCase()})</span>
            </h3>
            {outputTranscript && <CopyButton text={outputTranscript} />}
          </div>
          <p className="text-sm leading-relaxed text-ivory whitespace-pre-wrap">
            {outputTranscript || 'Real-time translated voice output and captions will appear here...'}
          </p>
        </Surface>
      </div>
    </div>
  );
}
