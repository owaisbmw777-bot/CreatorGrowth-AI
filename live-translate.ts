import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { LiveServerMessage, Modality } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import { getGeminiClient } from './gemini.ts';

export function attachLiveTranslateWebSocket(server: import('node:http').Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    if (reqUrl.pathname !== '/ws/live-translate') {
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', async (clientWs: WebSocket, request: IncomingMessage) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    const targetLanguageCode = reqUrl.searchParams.get('targetLang') || 'ur';

    let session: Awaited<ReturnType<ReturnType<typeof getGeminiClient>['live']['connect']>> | null = null;
    let isClosed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const ai = getGeminiClient();

      // Strictly follow gemini-3.5-live-translate-preview rules:
      // responseModalities: [Modality.AUDIO], inputAudioTranscription, outputAudioTranscription,
      // translationConfig, and NO systemInstruction or tools.
      session = await ai.live.connect({
        model: 'gemini-3.5-live-translate-preview',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          translationConfig: {
            targetLanguageCode,
            echoTargetLanguage: false,
          },
        },
        callbacks: {
          onopen: () => {
            sendSafe({ status: 'connected', targetLanguageCode });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendSafe({ inputTranscript: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              sendSafe({ outputTranscript: content.outputTranscription.text });
            }
            if (content?.interrupted) {
              sendSafe({ interrupted: true });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ audio: part.inlineData.data });
              }
            }
          },
          onerror: (err: any) => {
            sendSafe({ error: err?.message || 'Live translation stream error' });
          },
          onclose: () => {
            if (!isClosed) {
              sendSafe({ status: 'closed' });
            }
          },
        },
      });
    } catch (err: any) {
      sendSafe({ error: err?.message || 'Failed to start Gemini Live Translation session' });
      clientWs.close();
      return;
    }

    clientWs.on('message', (rawData) => {
      if (!session || isClosed) return;
      try {
        const parsed = JSON.parse(rawData.toString()) as { audio?: string };
        if (parsed.audio) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        }
      } catch {
        // Ignore malformed audio frames
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
    });
  });
}
