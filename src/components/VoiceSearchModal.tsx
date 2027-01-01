import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Sparkles, X } from 'lucide-react';
import {
  hasNativeFireVoiceBridge,
  isWebSpeechAvailable,
  stopNativeFireVoiceSearch,
  triggerNativeFireVoiceSearch,
  type FireRemoteAction,
  type SpeechRecognitionLike,
} from '../services/fireTvRemote';
import { BreezyBrandMark } from './BreezyBrandLogo';

interface VoiceSearchModalProps {
  voiceMicEnabled: boolean;
  onResult: (transcript: string) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

const EXAMPLE_COMMANDS = [
  'Action Movies',
  'Live Sports',
  'News',
  'Cooking Shows',
  'Kids Cartoons',
] as const;

/**
 * 10-foot Fire TV Alexa & Voice Remote listening modal.
 * Activates native Fire OS RecognizerIntent inside the Firestick APK or Web Speech API in browsers.
 */
export function VoiceSearchModal({
  voiceMicEnabled,
  onResult,
  onOpenSettings,
  onClose,
}: VoiceSearchModalProps) {
  const [status, setStatus] = useState<'listening' | 'processing' | 'error' | 'disabled'>(
    voiceMicEnabled ? 'listening' : 'disabled'
  );
  const [transcript, setTranscript] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const submittedRef = useRef(false);

  const commitTranscript = useCallback(
    (spoken: string) => {
      const clean = spoken.trim();
      if (!clean || submittedRef.current) return;
      submittedRef.current = true;
      setStatus('processing');
      setTranscript(clean);
      window.setTimeout(() => {
        onResult(clean);
      }, 220);
    },
    [onResult]
  );

  const startListening = useCallback(() => {
    if (!voiceMicEnabled) {
      setStatus('disabled');
      return;
    }
    submittedRef.current = false;
    setErrorText(null);
    setTranscript('');
    setStatus('listening');

    // 1. Native Fire TV Stick APK bridge (launches Fire OS / Alexa Voice Remote microphone recognizer)
    if (hasNativeFireVoiceBridge()) {
      const launched = triggerNativeFireVoiceSearch();
      if (launched) return;
    }

    // 2. Browser Web Speech API (Chrome / Edge / Amazon Silk / Android WebView)
    const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setStatus('error');
      setErrorText(
        'Voice microphone is ready on Fire TV Stick & Chrome/Edge. Pick a quick command below or type in Search.'
      );
      return;
    }

    try {
      recognitionRef.current?.abort();
      const rec = new SpeechCtor();
      rec.continuous = false;
      rec.interimResults = true;
      rec.lang = navigator.language || 'en-US';
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setStatus('listening');
      };

      rec.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item[0]?.transcript ?? '';
          if (item.isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }
        if (interim) setTranscript(interim);
        if (finalText.trim()) {
          commitTranscript(finalText);
        }
      };

      rec.onerror = (evt) => {
        if (submittedRef.current) return;
        setStatus('error');
        if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
          setErrorText(
            'Microphone permission was denied. Allow mic access in browser or Fire TV Settings → Applications → Breezy TV → Permissions.'
          );
        } else if (evt.error === 'no-speech') {
          setErrorText('No speech detected. Hold the Alexa Voice button on your remote and speak clearly.');
        } else {
          setErrorText(`Voice recognition paused (${evt.error}). Try again or pick a quick command below.`);
        }
      };

      rec.onend = () => {
        if (!submittedRef.current) {
          setStatus((prev) => (prev === 'listening' ? 'error' : prev));
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setStatus('error');
      setErrorText('Could not start microphone right now. Select a command below or try again.');
    }
  }, [commitTranscript, voiceMicEnabled]);

  useEffect(() => {
    if (!voiceMicEnabled) return;
    startListening();

    // Listen for native in-app Firestick SpeechRecognizer voice results (live interim + final)
    const onNativeVoice = (e: Event) => {
      const detail = (
        e as CustomEvent<{ query?: string; interim?: string; error?: string }>
      ).detail;
      if (detail?.interim && !submittedRef.current) {
        setStatus('listening');
        setErrorText(null);
        setTranscript(detail.interim);
      } else if (detail?.query) {
        commitTranscript(detail.query);
      } else if (detail?.error) {
        setStatus('error');
        setErrorText(detail.error);
      }
    };

    window.addEventListener('breezy-voice-result', onNativeVoice);
    return () => {
      window.removeEventListener('breezy-voice-result', onNativeVoice);
      stopNativeFireVoiceSearch();
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [commitTranscript, startListening, voiceMicEnabled]);

  const modalRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      const target =
        modalRef.current?.querySelector<HTMLElement>('[data-default-focus="true"]:not([disabled])') ??
        modalRef.current?.querySelector<HTMLElement>('button:not([disabled])');
      target?.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    const moveModalFocus = (delta: -1 | 1) => {
      const container = modalRef.current;
      if (!container) return;
      const buttons = Array.from(container.querySelectorAll<HTMLElement>('button:not([disabled])'));
      if (buttons.length === 0) return;
      const active = document.activeElement as HTMLElement | null;
      const idx = active ? buttons.indexOf(active) : -1;
      const nextIdx = idx === -1 ? 0 : (idx + delta + buttons.length) % buttons.length;
      buttons[nextIdx].focus({ preventScroll: true });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'BrowserBack') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        moveModalFocus(e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
      }
    };

    const onNativeRemoteKey = (evt: Event) => {
      const action = (evt as CustomEvent<{ action?: FireRemoteAction }>).detail?.action;
      if (!action) return;
      evt.stopImmediatePropagation();
      if (action === 'BACK') {
        onClose();
      } else if (action === 'LEFT' || action === 'UP') {
        moveModalFocus(-1);
      } else if (action === 'RIGHT' || action === 'DOWN') {
        moveModalFocus(1);
      } else if (action === 'SELECT' || action === 'PLAY_PAUSE' || action === 'PLAY') {
        const active = document.activeElement as HTMLElement | null;
        if (active && modalRef.current?.contains(active) && active.tagName === 'BUTTON') {
          active.click();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('breezy-remote-key', onNativeRemoteKey, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('breezy-remote-key', onNativeRemoteKey, true);
    };
  }, [onClose]);

  const nativeAvailable = hasNativeFireVoiceBridge();
  const webAvailable = isWebSpeechAvailable();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Alexa & Voice Search"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D12]/90 p-6 backdrop-blur-xl"
    >
      <div
        ref={modalRef}
        className="relative flex w-full max-w-2xl flex-col items-center gap-6 rounded-3xl border border-[#00D4FF]/45 bg-surface-container p-8 text-center shadow-[0_28px_90px_rgba(0,212,255,0.2)]"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close voice search"
          className="absolute top-5 right-5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-outline bg-surface-container-low text-on-surface-variant hover:border-primary hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-3">
          <BreezyBrandMark size="sm" />
          <span className="font-headline text-xl font-bold text-on-surface">
            In-App Voice Search
          </span>
        </div>

        {/* Live Microphone Indicator */}
        <div className="relative flex h-24 w-24 items-center justify-center">
          {status === 'listening' && (
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-ping rounded-full bg-[#00D4FF]/25"
            />
          )}
          <div
            className={`relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-colors ${
              status === 'listening'
                ? 'border-[#00FFB2] bg-gradient-to-br from-[#00D4FF] to-[#00FFB2] text-[#001F27] shadow-[0_0_32px_rgba(0,212,255,0.45)]'
                : status === 'processing'
                  ? 'border-[#00D4FF] bg-[#00D4FF]/20 text-[#00D4FF]'
                  : 'border-outline bg-surface-container-high text-on-surface-variant'
            }`}
          >
            {status === 'disabled' ? (
              <MicOff className="h-9 w-9" aria-hidden="true" />
            ) : (
              <Mic className="h-9 w-9" aria-hidden="true" />
            )}
          </div>
        </div>

        {/* Live Status / Transcript */}
        <div className="flex flex-col gap-1.5">
          <h2 className="font-headline text-[26px] font-bold text-on-surface">
            {status === 'disabled'
              ? 'Voice Microphone Disabled'
              : status === 'listening'
                ? transcript || 'Listening… Speak into your Fire TV remote'
                : status === 'processing'
                  ? `"${transcript}"`
                  : 'Ready for Voice Command'}
          </h2>
          <p className="font-body text-sm text-on-surface-variant">
            {status === 'disabled'
              ? 'Enable Voice Search Microphone under Settings → General to use in-app voice search.'
              : errorText
                ? errorText
                : nativeAvailable
                  ? 'Results stay inside Breezy TV only — shows matches & similar shows without leaving the app.'
                  : webAvailable
                    ? 'Speak any channel, show, movie genre, or command — results stay strictly inside Breezy TV.'
                    : 'Select a quick voice search below or press Back to type.'}
          </p>
        </div>

        {/* Quick Voice Command Presets (10-foot D-pad selectable) */}
        <div className="flex w-full flex-col gap-2.5 pt-1">
          <span className="inline-flex items-center justify-center gap-1.5 font-label text-xs font-semibold text-on-surface-variant">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Try saying or select a command</span>
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {EXAMPLE_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => commitTranscript(cmd)}
                className="cursor-pointer rounded-full border border-outline bg-surface-container-low px-4 py-2 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
              >
                &ldquo;{cmd}&rdquo;
              </button>
            ))}
          </div>
        </div>

        {/* Primary Modal Actions */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {status === 'disabled' ? (
            <button
              type="button"
              data-default-focus="true"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="cursor-pointer rounded-full bg-primary px-7 py-3 font-label text-base font-semibold text-on-primary shadow-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
            >
              Open Voice Settings
            </button>
          ) : (
            <button
              type="button"
              data-default-focus="true"
              onClick={startListening}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-7 py-3 font-label text-base font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
              <span>{status === 'listening' ? 'Restart Listening' : 'Listen Again'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-full border border-outline bg-surface-container-low px-7 py-3 font-label text-base font-semibold text-on-surface-variant hover:border-primary hover:text-on-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
