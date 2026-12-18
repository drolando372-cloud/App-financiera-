interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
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
  onTranscript: (text: string) => void;
  onInterim?: (text: string) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): () => void {
  // 1. Prefer native Android RecognizerIntent bridge when running inside the APK
  if (typeof window !== 'undefined' && window.AndroidBridge?.startVoiceDictation) {
    let cancelled = false;
    window.__onAndroidVoiceResult = (ok: boolean, textOrError: string) => {
      delete window.__onAndroidVoiceResult;
      if (cancelled) return;
      if (ok && textOrError.trim()) {
        callbacks.onTranscript(textOrError.trim());
      } else if (!ok && textOrError.trim()) {
        callbacks.onError(textOrError.trim());
      }
      callbacks.onEnd();
    };
    window.AndroidBridge.startVoiceDictation();
    return () => {
      cancelled = true;
      delete window.__onAndroidVoiceResult;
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
  recognition.maxAlternatives = 1;
  recognition.continuous = false;

  let finalText = '';
  let lastInterim = '';
  let finished = false;

  const finishOnce = () => {
    if (finished) return;
    finished = true;
    callbacks.onEnd();
  };

  recognition.onresult = (ev) => {
    let interim = '';
    let finalChunk = '';
    for (let i = 0; i < ev.results.length; i++) {
      const res = ev.results[i];
      const text = res[0]?.transcript || '';
      if (res.isFinal) {
        finalChunk += (finalChunk ? ' ' : '') + text;
      } else {
        interim += (interim ? ' ' : '') + text;
      }
    }
    if (finalChunk.trim()) {
      finalText = finalChunk.trim();
      callbacks.onTranscript(finalText);
    } else if (interim.trim()) {
      lastInterim = interim.trim();
      callbacks.onInterim?.(lastInterim);
    }
  };

  recognition.onerror = (ev) => {
    const code = ev.error;
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      callbacks.onError('Permite el acceso al micrófono para usar el dictado por voz.');
    } else if (code === 'no-speech') {
      callbacks.onError('No se escuchó voz. Toca el micrófono e intenta de nuevo.');
    } else if (code === 'audio-capture') {
      callbacks.onError('No se detectó micrófono disponible.');
    } else if (code === 'network') {
      callbacks.onError('El dictado necesita conexión o el servicio de voz de Google activo.');
    } else if (code !== 'aborted') {
      callbacks.onError('No se pudo completar el dictado de voz.');
    }
    finishOnce();
  };

  recognition.onend = () => {
    if (!finalText && lastInterim) {
      callbacks.onTranscript(lastInterim);
    }
    finishOnce();
  };

  try {
    recognition.start();
  } catch {
    callbacks.onError('No se pudo iniciar el micrófono.');
    finishOnce();
  }

  return () => {
    try {
      recognition.abort();
    } catch {
      // Ignore
    }
    finishOnce();
  };
}
