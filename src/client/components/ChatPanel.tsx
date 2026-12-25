import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type { ChatMessage, SuggestionsResponse, ToolCallTrace, UserPreferences, UserProfile } from '../types';

interface Props {
  user: UserProfile;
  messages: ChatMessage[];
  suggestions: SuggestionsResponse | null;
  preferences: UserPreferences | null;
  streaming: boolean;
  streamingText: string;
  liveTools: Array<{ name: string; args: Record<string, unknown>; done?: boolean; isError?: boolean; durationMs?: number }>;
  llmConfigured: boolean;
  onSend: (text: string) => void;
  onClearChat: () => void;
}

function ToolTraceList({ trace }: { trace: ToolCallTrace[] }) {
  const [open, setOpen] = useState(false);
  if (trace.length === 0) return null;

  const blockedCount = trace.filter((t) => t.isError).length;

  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-stone-100 hover:bg-stone-200/80 text-stone-700 transition cursor-pointer"
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        <Wrench className="w-3 h-3 text-orange-600" />
        <span>
          {trace.length} MCP tool{trace.length > 1 ? 's' : ''}
        </span>
        {blockedCount > 0 && (
          <span className="text-red-600 font-semibold">· {blockedCount} blocked</span>
        )}
      </button>

      {open && (
        <div className="mt-2 space-y-1.5">
          {trace.map((t, idx) => (
            <div
              key={`${t.name}-${idx}`}
              className={`rounded-xl border px-3 py-2 text-[11px] font-mono overflow-x-auto ${
                t.isError
                  ? 'bg-red-50/70 border-red-200 text-red-900'
                  : 'bg-stone-50 border-stone-200 text-stone-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="inline-flex items-center gap-1 font-semibold">
                  {t.isError ? (
                    <AlertTriangle className="w-3 h-3 text-red-600" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  )}
                  {t.name}
                </span>
                <span className="text-stone-400">{t.durationMs}ms</span>
              </div>
              <div className="text-stone-600">args: {JSON.stringify(t.args)}</div>
              <div className="text-stone-500 mt-0.5 line-clamp-3">
                result: {JSON.stringify(t.result).slice(0, 320)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Tiny safe markdown-ish renderer for bold, bullets, and inline code (zero innerHTML / XSS risk!) */
function MessageBody({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1 text-sm leading-relaxed">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const isBullet = /^\s*[-*•]\s+/.test(line);
        const content = isBullet ? line.replace(/^\s*[-*•]\s+/, '') : line;
        const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        const rendered = parts.map((p, idx) => {
          if (p.startsWith('**') && p.endsWith('**')) {
            return <strong key={idx} className="font-semibold text-stone-900">{p.slice(2, -2)}</strong>;
          }
          if (p.startsWith('`') && p.endsWith('`')) {
            return (
              <code key={idx} className="px-1 py-0.5 rounded bg-stone-100 text-orange-700 text-xs font-mono">
                {p.slice(1, -1)}
              </code>
            );
          }
          return <span key={idx}>{p}</span>;
        });

        if (isBullet) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="text-orange-500 font-bold">•</span>
              <div>{rendered}</div>
            </div>
          );
        }
        return <p key={i}>{rendered}</p>;
      })}
    </div>
  );
}

export function ChatPanel({
  user,
  messages,
  suggestions,
  preferences,
  streaming,
  streamingText,
  liveTools,
  llmConfigured,
  onSend,
  onClearChat,
}: Props) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const lastSpokenIdRef = useRef<string | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, liveTools]);

  // Bonus: read out new assistant replies when voice output toggle is ON
  useEffect(() => {
    if (!speakReplies || streaming || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest.role !== 'assistant' || latest.id === lastSpokenIdRef.current) return;
    lastSpokenIdRef.current = latest.id;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const plain = latest.content.replace(/[*`#]/g, '').slice(0, 400);
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(plain));
    }
  }, [messages, streaming, speakReplies]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || streaming) return;
    const text = input.trim();
    setInput('');
    onSend(text);
  }

  // Bonus: Voice input using browser Web Speech API
  function toggleVoice() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as Record<string, new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      }>).SpeechRecognition ||
      (window as unknown as Record<string, new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      }>).webkitSpeechRecognition;

    if (!SpeechRec) {
      alert('Voice input requires a Chromium browser (Chrome / Edge).');
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript || '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  const starterChips = [
    suggestions?.prompts?.[0] ?? `Order something spicy under ₹300 arriving in 30 mins`,
    'Kuch teekha ₹350 ke andar dikhao',
    'Something nice',
    ...(preferences?.usual_dishes?.[0]
      ? [`Order my usual ${preferences.usual_dishes[0].dish_name}`]
      : []),
  ];

  return (
    <div className="flex flex-col h-full bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between bg-gradient-to-r from-orange-50/70 to-white">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-stone-900">Genie Assistant</h2>
            <p className="text-[11px] text-stone-500">
              English & Hinglish · Guardrails active ({user.diet}
              {user.allergens.length > 0 ? `, no ${user.allergens.join('/')}` : ''})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            title={speakReplies ? 'Mute voice replies' : 'Read replies aloud'}
            onClick={() => setSpeakReplies((v) => !v)}
            className={`p-2 rounded-lg border text-xs transition cursor-pointer ${
              speakReplies
                ? 'bg-orange-50 border-orange-200 text-orange-700'
                : 'border-transparent text-stone-400 hover:bg-stone-100'
            }`}
          >
            {speakReplies ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            title="Clear chat"
            onClick={onClearChat}
            className="p-2 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!llmConfigured && (
        <div className="mx-4 mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
          <strong>Setup note:</strong> Set <code>GEMINI_API_KEY</code> in <code>.env</code> to enable live Gemini chat. All REST APIs, Explore browser, Cart, Orders, and <code>/mcp</code> server work right now!
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && !streaming && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mb-3">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-stone-900">
              {suggestions?.headline || 'What are you craving today?'}
            </h3>
            <p className="text-xs text-stone-500 max-w-sm mt-1 mb-5">
              {suggestions?.reason || `I'll search safe dishes in ${user.city} and always preview your order before placing it.`}
            </p>
            <div className="flex flex-wrap justify-center gap-2 max-w-lg">
              {starterChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => onSend(chip)}
                  className="text-xs px-3 py-2 rounded-full bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200/80 transition cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                m.role === 'user'
                  ? 'bg-orange-600 text-white rounded-br-sm'
                  : 'bg-stone-50 border border-stone-200/70 text-stone-800 rounded-bl-sm'
              }`}
            >
              {m.role === 'assistant' && <ToolTraceList trace={m.tool_trace} />}
              {m.role === 'user' ? (
                <p className="text-sm whitespace-pre-wrap">{m.content}</p>
              ) : (
                <MessageBody text={m.content} />
              )}
            </div>
          </div>
        ))}

        {streaming && (
          <div className="flex justify-start">
            <div className="max-w-[85%] rounded-2xl rounded-bl-sm px-4 py-2.5 bg-stone-50 border border-stone-200/70 text-stone-800">
              {liveTools.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {liveTools.map((t, idx) => (
                    <span
                      key={`${t.name}-${idx}`}
                      className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-mono ${
                        !t.done
                          ? 'bg-orange-100 text-orange-700 animate-pulse'
                          : t.isError
                            ? 'bg-red-100 text-red-700'
                            : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      <Wrench className="w-2.5 h-2.5" />
                      {t.name}
                      {t.done && t.durationMs !== undefined ? ` (${t.durationMs}ms)` : '...'}
                    </span>
                  ))}
                </div>
              )}
              {streamingText ? (
                <MessageBody text={streamingText} />
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-stone-400">
                  <span className="w-1.5 h-1.5 bg-orange-400 rounded-full animate-bounce" />
                  <span className="w-1.5 h-1.5 bg-orange-400 rounded-full animate-bounce [animation-delay:0.15s]" />
                  <span className="w-1.5 h-1.5 bg-orange-400 rounded-full animate-bounce [animation-delay:0.3s]" />
                  <span>Thinking...</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-stone-100 bg-stone-50/60 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleVoice}
          title={listening ? 'Stop listening' : 'Voice input (en-IN)'}
          className={`p-2.5 rounded-xl border transition cursor-pointer ${
            listening
              ? 'bg-red-500 border-red-500 text-white animate-pulse'
              : 'bg-white border-stone-200 text-stone-500 hover:text-orange-600'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Say "order something spicy under ₹300" or "make it two"...'
          className="flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
        />
        <button
          type="submit"
          disabled={streaming || !input.trim()}
          className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
