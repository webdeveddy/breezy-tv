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
 * Activates native Fire OS SpeechRecognizer inside the Firestick APK or Web Speech API in browsers.
 */
export function VoiceSearchModal({
  voiceMicEnabled,
  onResult,
  onOpenSettings,
  onClose,
}: VoiceSearchModalProps) {
  const [status, setStatus] = useState<'connecting' | 'listening' | 'processing' | 'idle' | 'error' | 'disabled'>(
    voiceMicEnabled ? 'connecting' : 'disabled'
  );
  const [transcript, setTranscript] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const onResultRef = useRef(onResult);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const sessionIdRef = useRef(0);
  const submittedRef = useRef(false);
  const latestTranscriptRef = useRef('');
  const startedAtRef = useRef(0);
  const hadErrorRef = useRef(false);
  const autoRetryCountRef = useRef(0);
  const startTimerRef = useRef<number | null>(null);
  const silenceCommitTimerRef = useRef<number | null>(null);
  const submitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  const clearTimers = useCallback(() => {
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
    if (silenceCommitTimerRef.current !== null) {
      window.clearTimeout(silenceCommitTimerRef.current);
      silenceCommitTimerRef.current = null;
    }
    if (submitTimerRef.current !== null) {
      window.clearTimeout(submitTimerRef.current);
      submitTimerRef.current = null;
    }
  }, []);

  const detachAndAbortRecognizer = useCallback((): boolean => {
    const active = recognitionRef.current;
    recognitionRef.current = null;
    if (!active) return false;
    try {
      active.onstart = null;
      active.onaudiostart = null;
      active.onsoundstart = null;
      active.onspeechstart = null;
      active.onresult = null;
      active.onerror = null;
      active.onend = null;
      active.abort();
    } catch {
      // Ignore abort errors on already-stopped recognizers
    }
    return true;
  }, []);

  const commitTranscript = useCallback(
    (spoken: string) => {
      const clean = spoken.trim();
      if (!clean || submittedRef.current || !mountedRef.current) return;
      submittedRef.current = true;
      sessionIdRef.current += 1;
      clearTimers();
      detachAndAbortRecognizer();
      stopNativeFireVoiceSearch();
      setStatus('processing');
      setErrorText(null);
      setTranscript(clean);
      submitTimerRef.current = window.setTimeout(() => {
        if (!mountedRef.current) return;
        onResultRef.current(clean);
      }, 200);
    },
    [clearTimers, detachAndAbortRecognizer]
  );

  const launchWebSpeechSession = useCallback(
    (sessionId: number, fromUserGesture: boolean) => {
      if (!mountedRef.current || sessionIdRef.current !== sessionId) return;

      const SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechCtor) {
        setStatus('error');
        setErrorText(
          'Voice microphone is supported on Fire TV Stick, Chrome, and Edge. Pick a quick command below or press Back to type.'
        );
        return;
      }

      const beginRecognition = () => {
        if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
        try {
          const rec = new SpeechCtor();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = navigator.language || 'en-US';
          rec.maxAlternatives = 1;

          startedAtRef.current = performance.now();
          hadErrorRef.current = false;

          rec.onstart = () => {
            if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
            setStatus('listening');
            setErrorText(null);
          };

          rec.onaudiostart = () => {
            if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
            setStatus('listening');
            setErrorText(null);
          };

          rec.onresult = (event) => {
            if (!mountedRef.current || sessionIdRef.current !== sessionId || submittedRef.current) {
              return;
            }
            let combinedFinal = '';
            let combinedInterim = '';
            for (let i = 0; i < event.results.length; i++) {
              const item = event.results[i];
              const text = item[0]?.transcript ?? '';
              if (item.isFinal) {
                combinedFinal += `${text} `;
              } else {
                combinedInterim += text;
              }
            }

            const fullSpoken = `${combinedFinal}${combinedInterim}`.replace(/\s+/g, ' ').trim();
            if (!fullSpoken) return;

            latestTranscriptRef.current = fullSpoken;
            setStatus('listening');
            setErrorText(null);
            setTranscript(fullSpoken);

            if (silenceCommitTimerRef.current !== null) {
              window.clearTimeout(silenceCommitTimerRef.current);
            }

            const hasFinal = combinedFinal.trim().length > 0 && combinedInterim.trim().length === 0;
            silenceCommitTimerRef.current = window.setTimeout(
              () => {
                if (!mountedRef.current || sessionIdRef.current !== sessionId || submittedRef.current) {
                  return;
                }
                if (latestTranscriptRef.current.trim()) {
                  commitTranscript(latestTranscriptRef.current);
                }
              },
              hasFinal ? 420 : 1250
            );
          };

          rec.onerror = (evt) => {
            if (!mountedRef.current || sessionIdRef.current !== sessionId || submittedRef.current) {
              return;
            }

            const errCode = evt?.error ?? 'unknown';

            // If we already captured spoken words before an error/timeout, submit them immediately.
            if (latestTranscriptRef.current.trim()) {
              commitTranscript(latestTranscriptRef.current);
              return;
            }

            // Aborted right after start is usually browser mic warmup or autoplay-policy gesture requirement
            if (errCode === 'aborted') {
              hadErrorRef.current = true;
              const elapsed = performance.now() - startedAtRef.current;
              if (elapsed < 1500 && autoRetryCountRef.current < 1) {
                autoRetryCountRef.current += 1;
                detachAndAbortRecognizer();
                startTimerRef.current = window.setTimeout(() => {
                  launchWebSpeechSession(sessionId, false);
                }, 300);
                return;
              }
              setStatus('idle');
              setErrorText('Microphone is ready. Press Start Listening and speak clearly.');
              return;
            }

            hadErrorRef.current = true;

            if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
              setStatus('error');
              setErrorText(
                'Microphone permission is blocked. Allow microphone access in your browser address bar or Fire TV Settings → Applications → Breezy TV → Permissions, then press Listen Again.'
              );
            } else if (errCode === 'audio-capture') {
              setStatus('error');
              setErrorText(
                'No active microphone was detected. Make sure your remote or device mic is connected, or choose a quick command below.'
              );
            } else if (errCode === 'no-speech') {
              setStatus('idle');
              setErrorText('No speech detected yet. Press Listen Again and speak clearly.');
            } else if (errCode === 'network') {
              setStatus('error');
              setErrorText(
                'Voice recognition could not reach the speech service. Check your internet connection or pick a quick command below.'
              );
            } else {
              setStatus('idle');
              setErrorText('Voice listening stopped. Press Listen Again or pick a quick command below.');
            }
          };

          rec.onend = () => {
            if (!mountedRef.current || sessionIdRef.current !== sessionId || submittedRef.current) {
              return;
            }
            recognitionRef.current = null;

            // Commit any captured interim transcript instead of throwing it away
            if (latestTranscriptRef.current.trim()) {
              commitTranscript(latestTranscriptRef.current);
              return;
            }

            if (hadErrorRef.current) return;

            // If browser ended immediately (< 1.4s) without listening, retry once automatically
            const elapsed = performance.now() - startedAtRef.current;
            if (elapsed < 1400 && autoRetryCountRef.current < 1) {
              autoRetryCountRef.current += 1;
              startTimerRef.current = window.setTimeout(() => {
                launchWebSpeechSession(sessionId, false);
              }, 260);
              return;
            }

            setStatus('idle');
            setErrorText('No speech detected. Press Listen Again and speak clearly.');
          };

          recognitionRef.current = rec;
          rec.start();
        } catch {
          if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
          setStatus('error');
          setErrorText('Could not start the microphone right now. Press Listen Again or pick a command below.');
        }
      };

      // When triggered directly by a user click and permission state is still 'prompt',
      // requesting a brief audio probe guarantees the browser shows the mic permission dialog.
      if (
        fromUserGesture &&
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices?.getUserMedia &&
        navigator.permissions?.query
      ) {
        navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .then((perm) => {
            if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
            if (perm.state === 'prompt') {
              navigator.mediaDevices
                .getUserMedia({ audio: true })
                .then((stream) => {
                  stream.getTracks().forEach((t) => t.stop());
                  if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
                  startTimerRef.current = window.setTimeout(beginRecognition, 150);
                })
                .catch(() => {
                  if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
                  setStatus('error');
                  setErrorText(
                    'Microphone permission was denied. Allow microphone access in your browser settings and press Listen Again.'
                  );
                });
            } else {
              beginRecognition();
            }
          })
          .catch(() => {
            beginRecognition();
          });
        return;
      }

      beginRecognition();
    },
    [commitTranscript, detachAndAbortRecognizer]
  );

  const startListening = useCallback(
    (fromUserGesture = false) => {
      if (!voiceMicEnabled) {
        setStatus('disabled');
        return;
      }

      clearTimers();
      const wasActive = detachAndAbortRecognizer();
      const sessionId = ++sessionIdRef.current;

      submittedRef.current = false;
      latestTranscriptRef.current = '';
      hadErrorRef.current = false;
      autoRetryCountRef.current = 0;

      setErrorText(null);
      setTranscript('');
      setStatus(fromUserGesture ? 'listening' : 'connecting');

      // 1. Native Fire TV Stick APK bridge (in-process Android SpeechRecognizer)
      if (hasNativeFireVoiceBridge()) {
        const delayMs = wasActive ? 180 : fromUserGesture ? 0 : 90;
        const runNative = () => {
          if (!mountedRef.current || sessionIdRef.current !== sessionId) return;
          setStatus('listening');
          const launched = triggerNativeFireVoiceSearch();
          if (!launched) {
            launchWebSpeechSession(sessionId, fromUserGesture);
          }
        };
        if (delayMs === 0) {
          runNative();
        } else {
          startTimerRef.current = window.setTimeout(runNative, delayMs);
        }
        return;
      }

      // 2. Browser Web Speech API (Chrome / Edge / Amazon Silk / Android WebView)
      // Wait briefly on mount (so React StrictMode dummy unmount cancels cleanly before mic starts)
      // or after aborting an active recognizer (so the audio device releases before re-opening).
      const delayMs = wasActive ? 220 : fromUserGesture ? 0 : 90;
      if (delayMs === 0) {
        launchWebSpeechSession(sessionId, true);
      } else {
        startTimerRef.current = window.setTimeout(() => {
          launchWebSpeechSession(sessionId, fromUserGesture);
        }, delayMs);
      }
    },
    [clearTimers, detachAndAbortRecognizer, launchWebSpeechSession, voiceMicEnabled]
  );

  // Temporarily mute active video playback while listening so TV audio does not drown out speech
  useEffect(() => {
    const videos = Array.from(document.querySelectorAll<HTMLVideoElement>('video'));
    const unmutedVideos: HTMLVideoElement[] = [];
    for (const v of videos) {
      if (!v.muted) {
        v.muted = true;
        unmutedVideos.push(v);
      }
    }
    return () => {
      for (const v of unmutedVideos) {
        if (document.contains(v)) {
          v.muted = false;
        }
      }
    };
  }, []);

  // Mount lifecycle: start voice listening cleanly once (safe under React StrictMode)
  useEffect(() => {
    mountedRef.current = true;
    if (voiceMicEnabled) {
      startListening(false);
    } else {
      setStatus('disabled');
    }

    const onNativeVoice = (e: Event) => {
      if (!mountedRef.current) return;
      const detail = (
        e as CustomEvent<{ query?: string; interim?: string; error?: string; ready?: boolean }>
      ).detail;
      if (detail?.ready && !submittedRef.current) {
        setStatus('listening');
        setErrorText(null);
      } else if (detail?.interim && !submittedRef.current) {
        latestTranscriptRef.current = detail.interim;
        setStatus('listening');
        setErrorText(null);
        setTranscript(detail.interim);
      } else if (detail?.query) {
        commitTranscript(detail.query);
      } else if (detail?.error && !submittedRef.current) {
        if (latestTranscriptRef.current.trim()) {
          commitTranscript(latestTranscriptRef.current);
          return;
        }
        setStatus('error');
        setErrorText(detail.error);
      }
    };

    window.addEventListener('breezy-voice-result', onNativeVoice);
    return () => {
      mountedRef.current = false;
      sessionIdRef.current += 1;
      window.removeEventListener('breezy-voice-result', onNativeVoice);
      clearTimers();
      detachAndAbortRecognizer();
      stopNativeFireVoiceSearch();
    };
  }, [clearTimers, commitTranscript, detachAndAbortRecognizer, startListening, voiceMicEnabled]);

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
  const isActivelyListening = status === 'listening' || status === 'connecting';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="In-App Voice Search"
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
          {isActivelyListening && (
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-ping rounded-full bg-[#00D4FF]/25"
            />
          )}
          <div
            className={`relative flex h-20 w-20 items-center justify-center rounded-full border-2 transition-colors ${
              isActivelyListening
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
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <h2 className="font-headline text-[26px] font-bold text-on-surface">
            {status === 'disabled'
              ? 'Voice Microphone Disabled'
              : status === 'connecting'
                ? 'Starting microphone…'
                : status === 'listening'
                  ? transcript || 'Listening… Speak now'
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
              onClick={() => startListening(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-7 py-3 font-label text-base font-semibold text-on-primary shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/50"
            >
              <Mic className="h-5 w-5" aria-hidden="true" />
              <span>
                {isActivelyListening
                  ? 'Restart Listening'
                  : status === 'idle'
                    ? 'Start Listening'
                    : 'Listen Again'}
              </span>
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
