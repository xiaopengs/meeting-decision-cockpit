import { useEffect, useState, useCallback } from 'react';
import type { TranscriptEvent } from '../types/meeting';

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

const isTauriRuntime = () => typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);

export function useMeetingStream() {
  const [isRecording, setIsRecording] = useState(false);
  const [privacyMode, setPrivacyMode] = useState<string>('exclude_from_capture');
  const [transcripts, setTranscripts] = useState<TranscriptEvent[]>([]);
  const [interim, setInterim] = useState<TranscriptEvent | null>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let unlisten: (() => void) | null = null;

    import('@tauri-apps/api/event').then(({ listen }) => {
      listen<TranscriptEvent>('meeting:transcript', (event) => {
        const payload = event.payload;
        if (payload.isFinal) {
          setTranscripts((prev) => [...prev, payload]);
          setInterim(null);
        } else {
          setInterim(payload);
        }
      }).then((fn) => {
        unlisten = fn;
      });
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const startCapture = useCallback(async () => {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('start_meeting_capture');
    }
    setIsRecording(true);
  }, []);

  const stopCapture = useCallback(async () => {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('stop_meeting_capture');
    }
    setIsRecording(false);
    setInterim(null);
  }, []);

  const togglePrivacy = useCallback(async (enabled: boolean) => {
    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      const mode = await invoke<string>('set_privacy_protection', { enabled });
      setPrivacyMode(mode);
    } else {
      setPrivacyMode(enabled ? 'exclude_from_capture' : 'disabled');
    }
  }, []);

  return {
    isTauri: isTauriRuntime(),
    isRecording,
    privacyMode,
    transcripts,
    interim,
    setTranscripts,
    startCapture,
    stopCapture,
    togglePrivacy,
  };
}
