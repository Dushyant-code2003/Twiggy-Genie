import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { ChatMessage, Order, OrderPreview, UserProfile } from '../../../shared/types';
import { CUISINE_LIST, CUISINE_MEDIA, FEATURED_POSTERS, HERO_POSTER } from '../lib/media';
import type { PreferenceSummary } from '../lib/types';
import { isVoiceInputSupported, startVoiceListening } from '../lib/voice';

interface ChatPaneProps {
  user: UserProfile;
  messages: ChatMessage[];
  streaming: boolean;
  llmConfigured: boolean;
  preferences: PreferenceSummary | null;
  traceCount?: number;
  onOpenMobileTraces?: () => void;
  onSend: (text: string) => void;
  onConfirmPreview: (preview: OrderPreview) => void;
  onOpenExplore: () => void;
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const rendered = parts.map((p, idx) => {
      if (p.startsWith('**') && p.endsWith('**')) {
        return (
          <strong key={idx} className="font-bold text-slate-900">
            {p.slice(2, -2)}
          </strong>
        );
      }
      if (p.startsWith('`') && p.endsWith('`')) {
        return (
          <code
            key={idx}
            className="rounded bg-slate-900/8 px-1.5 py-0.5 font-mono text-[11px] text-slate-800"
          >
            {p.slice(1, -1)}
          </code>
        );
      }
      return <React.Fragment key={idx}>{p}</React.Fragment>;
    });

    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      return (
        <div key={i} className="ml-2 flex gap-2">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-400" />
          <span>{rendered}</span>
        </div>
      );
    }
    return (
      <div key={i} className={line.trim() === '' ? 'h-2' : ''}>
        {rendered}
      </div>
    );
  });
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  user,
  messages,
  streaming,
  llmConfigured,
  preferences,
  traceCount = 0,
  onOpenMobileTraces,
  onSend,
  onConfirmPreview,
  onOpenExplore,
}) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const stopListenRef = useRef<(() => void) | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messages.length === 0) {
      if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
      return;
    }
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput('');
    onSend(trimmed);
  };

  const toggleVoice = () => {
    if (listening) {
      stopListenRef.current?.();
      setListening(false);
      return;
    }
    setVoiceNote('');
    setListening(true);
    stopListenRef.current = startVoiceListening({
      onTranscript: (text, isFinal) => {
        setInput(text);
        if (isFinal && text.trim()) {
          setListening(false);
          setVoiceNote('');
          setInput('');
          onSend(text.trim());
        }
      },
      onError: (msg) => {
        setVoiceNote(msg);
        setListening(false);
      },
      onEnd: () => {
        setListening(false);
      },
    });
  };

  return (
    <section className="glass-panel-strong flex h-full min-h-0 flex-col rounded-[28px] p-3.5 md:p-4">
      {/* Compact Header */}
      <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 via-amber-500 to-rose-500 text-white shadow-md shadow-orange-500/20">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="font-display text-sm font-extrabold tracking-tight text-slate-900">
              Genie Assistant
            </h1>
            <p className="text-[10.5px] text-slate-500">
              {user.city} · {user.diet.toUpperCase()}
              {user.allergens.length > 0 ? ` · No ${user.allergens.join(', ')}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {onOpenMobileTraces && (
            <button
              type="button"
              onClick={onOpenMobileTraces}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white/80 px-2.5 py-1 text-[10.5px] font-bold text-slate-700 lg:hidden"
            >
              Traces ({traceCount})
            </button>
          )}
          <span className="hidden items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/90 px-2.5 py-1 text-[10px] font-bold text-emerald-800 sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            Safety checks on
          </span>
        </div>
      </div>

      {!llmConfigured && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
          <span>
            <strong>LLM key missing:</strong> Add <code className="rounded bg-amber-100 px-1">GEMINI_API_KEY</code> in <code className="rounded bg-amber-100 px-1">.env</code>.
          </span>
          <button
            type="button"
            onClick={onOpenExplore}
            className="rounded-xl bg-amber-600 px-2.5 py-1 text-[10.5px] font-bold text-white"
          >
            Explore Menus
          </button>
        </div>
      )}

      {/* Messages OR Rich Visual Food Home */}
      <div ref={scrollContainerRef} className="spatial-scroll flex-1 space-y-3 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="space-y-3.5 pb-2">
            {/* Hero Editorial Poster Banner */}
            <div className="group relative h-[196px] overflow-hidden rounded-[24px] shadow-lg sm:h-[212px]">
              <img
                src={HERO_POSTER}
                alt="Fresh Indian feast banner"
                className="h-full w-full object-cover object-right transition duration-700 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/60 to-transparent" />
              <div className="absolute inset-0 flex flex-col justify-between p-4 text-white sm:p-5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider backdrop-blur-md">
                    {user.city} · Live Kitchens
                  </span>
                  <span className="rounded-full border border-emerald-300/40 bg-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold backdrop-blur-md">
                    {user.diet.toUpperCase()} SAFE
                  </span>
                </div>
                <div className="max-w-sm">
                  <h2 className="font-display text-xl font-extrabold leading-tight tracking-tight sm:text-2xl">
                    Hey {user.name.split(' ')[0]},
                    <br />
                    what are you craving?
                  </h2>
                  <p className="mt-1 text-[11.5px] text-white/85">
                    Tap a poster below, type in Hinglish, or tap the mic to order hands-free.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onOpenExplore}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-[11px] font-bold text-slate-900 shadow transition hover:bg-amber-300"
                    >
                      Explore 120 <ArrowRight className="h-3 w-3" />
                    </button>
                    {preferences?.suggestion_text && (
                      <button
                        type="button"
                        onClick={() => onSend(preferences.suggestion_text!)}
                        className="rounded-full border border-white/30 bg-white/15 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur-md hover:bg-white/25"
                      >
                        Reorder usual
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Cuisine Story Strip (Photo Thumbnails) */}
            <div>
              <div className="mb-2 flex items-center justify-between px-0.5">
                <span className="font-display text-xs font-extrabold tracking-tight text-slate-900">
                  Browse by Craving
                </span>
                <button
                  type="button"
                  onClick={onOpenExplore}
                  className="text-[11px] font-bold text-orange-600 hover:underline"
                >
                  See all
                </button>
              </div>
              <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                {CUISINE_LIST.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onSend(`Show me ${c} dishes in ${user.city}`)}
                    className="group flex shrink-0 flex-col items-center gap-1 text-center"
                  >
                    <div className="h-14 w-14 overflow-hidden rounded-2xl border-2 border-white shadow-md transition group-hover:-translate-y-0.5 group-hover:border-orange-300">
                      <img
                        src={CUISINE_MEDIA[c].image}
                        alt={c}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-110"
                      />
                    </div>
                    <span className="max-w-[64px] truncate text-[10.5px] font-semibold text-slate-700">
                      {c}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* 2×2 Editorial Food Posters */}
            <div>
              <div className="mb-2 px-0.5">
                <span className="font-display text-xs font-extrabold tracking-tight text-slate-900">
                  Curated Posters for You
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {FEATURED_POSTERS.map((poster) => (
                  <button
                    key={poster.id}
                    type="button"
                    onClick={() => onSend(poster.prompt)}
                    className="group relative h-[126px] overflow-hidden rounded-[22px] border border-white/80 text-left shadow-md transition hover:-translate-y-0.5 hover:shadow-xl"
                  >
                    <img
                      src={poster.image}
                      alt={poster.title}
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                    />
                    <div className={`absolute inset-0 bg-gradient-to-t ${poster.gradient}`} />
                    <div className="absolute inset-0 flex flex-col justify-between p-3 text-white">
                      <span className="w-fit rounded-full border border-white/30 bg-black/25 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider backdrop-blur-md">
                        {poster.badge}
                      </span>
                      <div>
                        <div className="font-display text-sm font-extrabold leading-tight">
                          {poster.title}
                        </div>
                        <div className="text-[10.5px] text-white/85">{poster.subtitle}</div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-3xl px-4 py-3 text-[13px] leading-relaxed shadow-sm ${
                  m.role === 'user'
                    ? 'rounded-br-md bg-slate-900 text-white'
                    : 'rounded-bl-md border border-white/90 bg-white/80 text-slate-800 backdrop-blur-md'
                }`}
              >
                {m.role === 'assistant' ? renderFormattedText(m.content || (streaming ? 'Thinking…' : '')) : m.content}
              </div>

              {m.preview && (
                <div className="glass-panel mt-2 w-full max-w-md rounded-3xl border border-orange-200/80 p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-extrabold text-slate-900">
                      Order Confirmation Required
                    </span>
                    <code className="rounded-full bg-slate-900/8 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                      {m.preview.confirmation_id}
                    </code>
                  </div>

                  <div className="mt-2 space-y-1 text-xs text-slate-700">
                    {m.preview.items.map((item) => (
                      <div key={item.dish_id} className="flex justify-between">
                        <span>
                          {item.quantity}× {item.dish_name}
                        </span>
                        <span className="font-semibold">₹{item.line_total}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-xs font-extrabold text-slate-900">
                    <span>Total (all-inclusive)</span>
                    <span>₹{m.preview.total}</span>
                  </div>

                  {m.preview.requires_extra_confirmation && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 p-2 text-[11px] font-medium text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>
                        Exceeds ₹{m.preview.high_value_threshold}. Explicit re-confirmation required.
                      </span>
                    </div>
                  )}

                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => onConfirmPreview(m.preview!)}
                      className="flex-1 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 py-2 text-xs font-bold text-white shadow-md transition hover:brightness-105"
                    >
                      {m.preview.requires_extra_confirmation
                        ? `Yes, confirm ₹${m.preview.total}`
                        : `Yes, place order · ₹${m.preview.total}`}
                    </button>
                  </div>
                </div>
              )}

              {m.order && <InlineOrderBadge order={m.order} />}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {voiceNote && (
        <div className="mt-1.5 text-center text-[11px] font-medium text-rose-600">{voiceNote}</div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="mt-2.5 flex items-center gap-2 rounded-full border border-white/95 bg-white/85 p-1.5 shadow-lg shadow-slate-900/5 backdrop-blur-xl"
      >
        <button
          type="button"
          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          onClick={toggleVoice}
          disabled={streaming || !isVoiceInputSupported()}
          title={
            isVoiceInputSupported()
              ? listening
                ? 'Stop listening'
                : 'Voice order (Speech-to-Text)'
              : 'Voice input requires Chrome or Edge'
          }
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
            listening
              ? 'voice-pulse bg-orange-500 text-white'
              : 'bg-slate-100 text-slate-600 hover:bg-orange-100 hover:text-orange-600 disabled:opacity-40'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            listening
              ? 'Listening… speak now'
              : 'Ask Genie anything…'
          }
          className="min-w-0 flex-1 bg-transparent px-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none"
        />

        <button
          type="submit"
          aria-label="Send message"
          disabled={streaming || !input.trim()}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white shadow-md transition hover:bg-orange-600 disabled:opacity-35"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
};

const InlineOrderBadge: React.FC<{ order: Order }> = ({ order }) => (
  <div className="glass-soft mt-2 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs">
    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
    <div>
      <div className="font-bold text-emerald-950">
        Order {order.id} · {order.status}
      </div>
      <div className="text-[11px] text-emerald-800">
        ₹{order.total} · Live updates in Orders
      </div>
    </div>
  </div>
);
