/**
 * Bonus feature: Voice Ordering (Speech-in via Web Speech Recognition + Speech-out via SpeechSynthesis).
 * Zero external API keys required; gracefully degrades on unsupported browsers.
 */

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isVoiceInputSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function isVoiceOutputSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function startVoiceListening(handlers: {
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (msg: string) => void;
  onEnd: () => void;
}): () => void {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    handlers.onError('Voice input is not supported in this browser. Try Chrome or Edge.');
    handlers.onEnd();
    return () => {};
  }

  const recognition = new Ctor();
  recognition.lang = 'en-IN';
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.continuous = false;

  recognition.onresult = (event) => {
    let transcript = '';
    let isFinal = false;
    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
      if (event.results[i].isFinal) isFinal = true;
    }
    handlers.onTranscript(transcript.trim(), isFinal);
  };

  recognition.onerror = (event) => {
    if (event.error !== 'aborted') {
      handlers.onError(`Mic error: ${event.error}`);
    }
  };

  recognition.onend = () => handlers.onEnd();

  try {
    recognition.start();
  } catch (err) {
    handlers.onError(err instanceof Error ? err.message : 'Unable to start microphone.');
    handlers.onEnd();
  }

  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}

export function speakText(text: string): void {
  if (!isVoiceOutputSupported()) return;
  try {
    window.speechSynthesis.cancel();
    const cleaned = text
      .replace(/\*\*/g, '')
      .replace(/`/g, '')
      .replace(/₹/g, 'rupees ')
      .replace(/[#_>~]/g, '')
      .slice(0, 420);
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = 'en-IN';
    utter.rate = 1.04;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech synthesis errors
  }
}

export function stopSpeaking(): void {
  if (!isVoiceOutputSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
