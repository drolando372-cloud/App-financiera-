interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      length: number;
      [altIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getWebSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isVoiceDictationSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.AndroidBridge?.startVoiceDictation || getWebSpeechCtor());
}

export function startVoiceDictation(callbacks: {
  onTranscript: (text: string, alternatives?: string[]) => void;
  onInterim?: (text: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): () => void {
  // 1. Prefer native Android RecognizerIntent bridge when running inside the APK
  if (typeof window !== 'undefined' && window.AndroidBridge?.startVoiceDictation) {
    let cancelled = false;
    let settled = false;

    const cleanup = () => {
      delete window.__onAndroidVoiceResults;
      delete window.__onAndroidVoiceResult;
    };

    const finishWithAlternatives = (ok: boolean, alternatives: string[], errMsg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (cancelled) return;
      if (ok && alternatives.length > 0) {
        callbacks.onTranscript(alternatives[0], alternatives);
      } else if (!ok && errMsg.trim()) {
        callbacks.onError(errMsg.trim());
      }
      callbacks.onEnd();
    };

    window.__onAndroidVoiceResults = (ok: boolean, jsonOrError: string) => {
      if (!ok) {
        finishWithAlternatives(false, [], jsonOrError || '');
        return;
      }
      try {
        const parsed = JSON.parse(jsonOrError);
        if (Array.isArray(parsed)) {
          const alts = parsed
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean);
          if (alts.length > 0) {
            finishWithAlternatives(true, alts, '');
            return;
          }
        }
      } catch {
        // Fallback if plain string was passed
      }
      const trimmed = (jsonOrError || '').trim();
      finishWithAlternatives(Boolean(trimmed), trimmed ? [trimmed] : [], '');
    };

    // Legacy single-string callback fallback
    window.__onAndroidVoiceResult = (ok: boolean, textOrError: string) => {
      const trimmed = (textOrError || '').trim();
      finishWithAlternatives(ok && Boolean(trimmed), trimmed ? [trimmed] : [], ok ? '' : trimmed);
    };

    window.AndroidBridge.startVoiceDictation();
    return () => {
      cancelled = true;
      settled = true;
      cleanup();
    };
  }

  // 2. Standard Web Speech API (Chrome Android, Chrome Desktop, Edge, Safari)
  const Ctor = getWebSpeechCtor();
  if (!Ctor) {
    callbacks.onError('Tu navegador no tiene dictado por voz. Escribe el movimiento arriba.');
    callbacks.onEnd();
    return () => {};
  }

  const recognition = new Ctor();
  recognition.lang = 'es-CO';
  recognition.interimResults = true;
  recognition.maxAlternatives = 5;
  recognition.continuous = true;

  let finished = false;
  let lastAlternatives: string[] = [];
  let lastInterim = '';
  let lastFinalJoined = '';
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  let userStopped = false;

  const clearSilenceTimer = () => {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  const finishOnce = () => {
    if (finished) return;
    finished = true;
    clearSilenceTimer();
    if (lastFinalJoined.trim()) {
      callbacks.onTranscript(lastFinalJoined.trim(), lastAlternatives.length > 0 ? lastAlternatives : [lastFinalJoined.trim()]);
    } else if (lastInterim.trim()) {
      callbacks.onTranscript(lastInterim.trim(), [lastInterim.trim()]);
    }
    callbacks.onEnd();
  };

  const bumpSilenceTimer = (ms: number) => {
    clearSilenceTimer();
    silenceTimer = setTimeout(() => {
      try {
        recognition.stop();
      } catch {
        finishOnce();
      }
    }, ms);
  };

  recognition.onresult = (ev) => {
    const finalParts: string[] = [];
    const altCombinations: string[][] = [];
    let interimParts: string[] = [];

    for (let i = 0; i < ev.results.length; i++) {
      const res = ev.results[i];
      const top = res[0]?.transcript?.trim() || '';
      if (!top) continue;
      if (res.isFinal) {
        finalParts.push(top);
        const segAlts: string[] = [];
        const maxSegAlts = Math.min(res.length || 1, 5);
        for (let a = 0; a < maxSegAlts; a++) {
          const cand = res[a]?.transcript?.trim();
          if (cand && !segAlts.includes(cand)) segAlts.push(cand);
        }
        altCombinations.push(segAlts);
      } else {
        interimParts.push(top);
      }
    }

    lastFinalJoined = finalParts.join(' ').replace(/\s+/g, ' ').trim();
    const interimCombined = [lastFinalJoined, ...interimParts].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

    if (altCombinations.length > 0) {
      // Build full alternative sentences by swapping alternatives in the latest/each segment
      const combinedAlts = new Set<string>();
      combinedAlts.add(lastFinalJoined);
      for (let segIdx = 0; segIdx < altCombinations.length; segIdx++) {
        for (const alt of altCombinations[segIdx]) {
          const built = finalParts
            .map((p, idx) => (idx === segIdx ? alt : p))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (built) combinedAlts.add(built);
        }
      }
      lastAlternatives = Array.from(combinedAlts).slice(0, 8);
    }

    if (interimCombined) {
      lastInterim = interimCombined;
      callbacks.onInterim?.(interimCombined);
    }

    // Allow a comfortable pause between words ("transferencia de ... Nequi ... a ... Cajita Nu ... 50 mil")
    bumpSilenceTimer(finalParts.length > 0 && interimParts.length === 0 ? 2200 : 3200);
  };

  recognition.onerror = (ev) => {
    const code = ev.error;
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      callbacks.onError('Permite el acceso al micrófono para usar el dictado por voz.');
    } else if (code === 'no-speech' && !lastFinalJoined && !lastInterim) {
      callbacks.onError('No se escuchó voz. Toca el micrófono e intenta de nuevo.');
    } else if (code === 'audio-capture') {
      callbacks.onError('No se detectó micrófono disponible.');
    } else if (code === 'network') {
      callbacks.onError('El dictado necesita conexión o el servicio de voz de Google activo.');
    } else if (code !== 'aborted' && code !== 'no-speech') {
      callbacks.onError('No se pudo completar el dictado de voz.');
    }
    finishOnce();
  };

  recognition.onend = () => {
    finishOnce();
  };

  try {
    recognition.start();
    // Initial timeout if user never speaks
    bumpSilenceTimer(6000);
  } catch {
    callbacks.onError('No se pudo iniciar el micrófono.');
    finishOnce();
  }

  return () => {
    if (userStopped) return;
    userStopped = true;
    clearSilenceTimer();
    try {
      // Stop gracefully so final words are committed instead of discarded
      recognition.stop();
    } catch {
      finishOnce();
    }
  };
}
