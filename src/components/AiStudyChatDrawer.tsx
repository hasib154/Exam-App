import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Loader2,
  Trash2,
  Copy,
  Check,
  BookOpen,
  FileText,
} from 'lucide-react';
import type { Subject, Chapter, Material, UILanguage } from '../types';
import { COMMON_CHAPTER_ID } from '../lib/firebase';

export interface ChatPrefillRequest {
  id: number;
  subjectId?: string;
  chapterId?: string;
  prompt?: string;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface Props {
  lang: UILanguage;
  subjects: Subject[];
  chapters: Chapter[];
  materials: Material[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prefillRequest: ChatPrefillRequest | null;
}

// Safe pure-React formatted message renderer (zero dangerouslySetInnerHTML)
function renderFormattedLine(line: string, keyPrefix: string) {
  const segments = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return segments.map((seg, i) => {
    if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
      return (
        <strong key={`${keyPrefix}_${i}`} className="font-semibold text-slate-900">
          {seg.slice(2, -2)}
        </strong>
      );
    }
    if (seg.startsWith('`') && seg.endsWith('`') && seg.length > 2) {
      return (
        <code
          key={`${keyPrefix}_${i}`}
          className="px-1.5 py-0.5 text-xs font-mono bg-slate-100 text-slate-800 rounded"
        >
          {seg.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}_${i}`}>{seg}</React.Fragment>;
  });
}

function SafeMessageBody({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-bold text-slate-900 pt-1">
              {renderFormattedLine(trimmed.slice(4), `h3_${idx}`)}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={idx} className="text-sm font-bold text-slate-900 pt-1">
              {renderFormattedLine(trimmed.slice(3), `h2_${idx}`)}
            </h3>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-slate-400 select-none mt-0.5">•</span>
              <span className="flex-1">
                {renderFormattedLine(trimmed.slice(2), `li_${idx}`)}
              </span>
            </div>
          );
        }
        return <p key={idx}>{renderFormattedLine(line, `p_${idx}`)}</p>;
      })}
    </div>
  );
}

export function AiStudyChatDrawer({
  lang,
  subjects,
  chapters,
  materials,
  open,
  onOpenChange,
  prefillRequest,
}: Props) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('all');
  const [selectedChapterId, setSelectedChapterId] = useState<string>('all');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement | null>(null);
  const lastPrefillIdRef = useRef<number>(0);

  // Apply external context prefill (e.g., from a chapter box or Take Test with Gemini feedback)
  useEffect(() => {
    if (!prefillRequest || prefillRequest.id === lastPrefillIdRef.current) return;
    lastPrefillIdRef.current = prefillRequest.id;
    if (prefillRequest.subjectId) {
      setSelectedSubjectId(prefillRequest.subjectId);
      setSelectedChapterId(prefillRequest.chapterId || 'all');
    }
    if (prefillRequest.prompt) {
      setInput(prefillRequest.prompt);
    }
    onOpenChange(true);
  }, [prefillRequest, onOpenChange]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, streaming, open]);

  // Resolve active subject / chapter scope safely
  const activeSubject =
    selectedSubjectId !== 'all'
      ? subjects.find((s) => s.id === selectedSubjectId) || null
      : null;
  const availableChapters = activeSubject
    ? chapters.filter((c) => c.subjectId === activeSubject.id)
    : [];
  const activeChapter =
    activeSubject && selectedChapterId !== 'all'
      ? availableChapters.find((c) => c.id === selectedChapterId) || null
      : null;

  // Build grounded chapters + materials context for Gemini
  const buildGroundedPayload = () => {
    if (!activeSubject) {
      const topChapters = chapters.slice(0, 15).map((ch) => ({
        id: ch.id,
        code: ch.code,
        name: ch.name,
        materials: materials
          .filter((m) => m.chapterId === ch.id)
          .map((m) => ({ title: m.title, extractedText: m.extractedText })),
      }));
      const commonAll = materials
        .filter((m) => m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common')
        .slice(0, 8)
        .map((m) => ({
          title: `[Common Source] ${m.title}`,
          extractedText: m.extractedText,
        }));
      if (commonAll.length > 0) {
        topChapters.unshift({
          id: COMMON_CHAPTER_ID,
          code: 'COMMON',
          name: lang === 'bn' ? 'সাধারণ / কমন সোর্সসমূহ' : 'Common Subject Sources',
          materials: commonAll,
        });
      }
      const sourceCount = topChapters.reduce((sum, c) => sum + c.materials.length, 0);
      return {
        subjectName: lang === 'bn' ? 'সকল বিষয়' : 'All Subjects',
        subjectCode: '',
        scopeLabel: lang === 'bn' ? 'সকল বিষয় ও সোর্স' : 'All Subjects & Sources',
        chapters: topChapters,
        sourceCount,
      };
    }

    const commonMats = materials
      .filter(
        (m) =>
          m.subjectId === activeSubject.id &&
          (m.chapterId === COMMON_CHAPTER_ID || m.scope === 'common'),
      )
      .map((m) => ({
        title: `[Common Subject Source] ${m.title}`,
        extractedText: m.extractedText,
      }));

    if (activeChapter) {
      const chMats = materials
        .filter((m) => m.chapterId === activeChapter.id)
        .map((m) => ({ title: m.title, extractedText: m.extractedText }));
      const combined = [...chMats, ...commonMats];
      return {
        subjectName: activeSubject.name,
        subjectCode: activeSubject.code,
        scopeLabel: `${activeSubject.name} · ${activeChapter.code} — ${activeChapter.name}`,
        chapters: [
          {
            id: activeChapter.id,
            code: activeChapter.code,
            name: activeChapter.name,
            materials: combined,
          },
        ],
        sourceCount: combined.length,
      };
    }

    const chList = availableChapters.map((ch, idx) => ({
      id: ch.id,
      code: ch.code,
      name: ch.name,
      materials: [
        ...materials
          .filter((m) => m.chapterId === ch.id)
          .map((m) => ({ title: m.title, extractedText: m.extractedText })),
        ...(idx === 0 ? commonMats : []),
      ],
    }));

    if (chList.length === 0 && commonMats.length > 0) {
      chList.push({
        id: COMMON_CHAPTER_ID,
        code: activeSubject.code,
        name: lang === 'bn' ? 'সাধারণ / কমন সোর্স' : 'Common Subject Sources',
        materials: commonMats,
      });
    }

    const sourceCount = chList.reduce((sum, c) => sum + c.materials.length, 0);
    return {
      subjectName: activeSubject.name,
      subjectCode: activeSubject.code,
      scopeLabel: `${activeSubject.name} (${lang === 'bn' ? 'সব চ্যাপ্টার ও কমন সোর্স' : 'All Chapters & Common Sources'})`,
      chapters: chList,
      sourceCount,
    };
  };

  const grounded = buildGroundedPayload();

  const sendMessage = async (textOverride?: string) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || streaming) return;

    const userMsg: ChatMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const modelId = `m_${Date.now() + 1}`;
    const nextHistory = [...messages, userMsg];

    setMessages([...nextHistory, { id: modelId, role: 'model', text: '' }]);
    setInput('');
    setError(null);
    setStreaming(true);

    try {
      const resp = await fetch('/api/gemini-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subjectName: grounded.subjectName,
          subjectCode: grounded.subjectCode,
          scopeLabel: grounded.scopeLabel,
          chapters: grounded.chapters,
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          language: lang,
        }),
      });

      if (!resp.ok || !resp.body) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Could not reach Gemini AI Chatbox.');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const ev of events) {
          const line = ev
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;
          try {
            const payload = JSON.parse(jsonStr) as {
              text?: string;
              done?: boolean;
              error?: string;
            };
            if (payload.error) {
              throw new Error(payload.error);
            }
            if (payload.text) {
              accumulated += payload.text;
              setMessages((prev) =>
                prev.map((m) => (m.id === modelId ? { ...m, text: accumulated } : m)),
              );
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && !parseErr.message.includes('JSON')) {
              throw parseErr;
            }
          }
        }
      }

      if (!accumulated.trim()) {
        setMessages((prev) => prev.filter((m) => m.id !== modelId));
        throw new Error(
          lang === 'bn'
            ? 'জেমিনি থেকে কোনো উত্তর পাওয়া যায়নি। আবার চেষ্টা করুন।'
            : 'No response received from Gemini. Please try again.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setMessages((prev) => prev.filter((m) => !(m.id === modelId && !m.text)));
    } finally {
      setStreaming(false);
    }
  };

  const quickPrompts =
    lang === 'bn'
      ? [
          'এই চ্যাপ্টারের মূল ধারণাগুলো সংক্ষেপে বুঝিয়ে দাও',
          'গুরুত্বপূর্ণ সংজ্ঞা ও সূত্রগুলোর তালিকা তৈরি করো',
          'পরীক্ষার জন্য সবচেয়ে গুরুত্বপূর্ণ সম্ভাব্য প্রশ্ন ও উত্তর দাও',
          'একটি কঠিন টপিক সহজ উদাহরণসহ ব্যাখ্যা করো',
        ]
      : [
          'Summarize the key concepts of this scope',
          'List the essential definitions and formulas',
          'Give likely exam questions with crisp answers',
          'Explain the hardest concept with a simple example',
        ];

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  return (
    <>
      {/* Persistent Floating Launch Button (bottom-right) */}
      {!open && (
        <button
          type="button"
          onClick={() => onOpenChange(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 text-xs font-semibold text-white bg-slate-900 hover:bg-blue-700 rounded-xl shadow-lg transition-colors cursor-pointer"
          aria-label={lang === 'bn' ? 'এআই চ্যাটবক্স খুলুন' : 'Open AI Study Chatbox'}
        >
          <MessageSquare className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">
            {lang === 'bn' ? 'জেমিনি এআই চ্যাট' : 'Gemini AI Chat'}
          </span>
        </button>
      )}

      {/* Slide-Over Context-Grounded AI Study Chatbox */}
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/35">
          <div
            className="flex-1"
            onClick={() => onOpenChange(false)}
            aria-hidden="true"
          />

          <aside
            role="dialog"
            aria-label={lang === 'bn' ? 'জেমিনি এআই স্টাডি চ্যাটবক্স' : 'Gemini AI Study Chatbox'}
            className="w-full max-w-lg bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col"
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-700 shrink-0" />
                  <h2 className="text-sm font-bold text-slate-900 truncate">
                    {lang === 'bn' ? 'জেমিনি এআই স্টাডি চ্যাটবক্স' : 'Gemini AI Study Chatbox'}
                  </h2>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 truncate">
                  {lang === 'bn'
                    ? 'আপনার চ্যাপ্টার ও সোর্স ম্যাটেরিয়াল অনুযায়ী তাৎক্ষণিক উত্তর'
                    : 'Context-grounded answers from your chapters & uploaded sources'}
                </p>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setError(null);
                    }}
                    title={lang === 'bn' ? 'চ্যাট মুছুন' : 'Clear chat'}
                    aria-label="Clear chat"
                    className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close chatbox"
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Grounded Subject & Chapter Context Selector */}
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {lang === 'bn' ? 'বিষয় নির্বাচন' : 'Subject Scope'}
                  </label>
                  <select
                    value={activeSubject?.id || 'all'}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      setSelectedChapterId('all');
                    }}
                    className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="all">
                      {lang === 'bn' ? 'সকল বিষয়' : 'All Subjects'}
                    </option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.code} — {sub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {lang === 'bn' ? 'চ্যাপ্টার নির্বাচন' : 'Chapter Scope'}
                  </label>
                  <select
                    value={activeChapter?.id || 'all'}
                    disabled={!activeSubject || availableChapters.length === 0}
                    onChange={(e) => setSelectedChapterId(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="all">
                      {lang === 'bn'
                        ? 'সব চ্যাপ্টার ও কমন সোর্স'
                        : 'All Chapters & Common Sources'}
                    </option>
                    {availableChapters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.code} — {ch.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
                <FileText className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span className="font-sans">
                  {grounded.sourceCount > 0
                    ? lang === 'bn'
                      ? `${grounded.sourceCount}টি আপলোড করা সোর্স ম্যাটেরিয়াল যুক্ত আছে`
                      : `${grounded.sourceCount} uploaded study source(s) grounded`
                    : lang === 'bn'
                      ? 'সিলেবাস-ভিত্তিক উত্তর (সোর্স আপলোড করলে তা থেকে সরাসরি রেফারেন্স দেবে)'
                      : 'Curriculum-grounded mode (upload PDFs/notes for direct source citations)'}
                </span>
              </div>
            </div>

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
              {messages.length === 0 ? (
                <div className="py-6 space-y-5">
                  <div className="text-center space-y-1.5">
                    <BookOpen className="w-7 h-7 text-blue-700 mx-auto" />
                    <h3 className="text-sm font-bold text-slate-900">
                      {lang === 'bn'
                        ? 'যেকোনো টপিক, সূত্র বা প্রশ্ন জিজ্ঞাসা করুন'
                        : 'Ask anything about your selected chapter or notes'}
                    </h3>
                    <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                      {lang === 'bn'
                        ? 'জেমিনি আপনার আপলোড করা PDF, Samsung Notes এবং কমন সোর্স পড়ে প্রাসঙ্গিক ও নির্ভুল ব্যাখ্যা দেবে।'
                        : 'Gemini reads your uploaded PDFs, Samsung Notes imports, and common sources to deliver accurate explanations.'}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-600">
                      {lang === 'bn' ? 'দ্রুত প্রশ্ন শুরু করুন:' : 'Quick study prompts:'}
                    </p>
                    <div className="grid grid-cols-1 gap-2">
                      {quickPrompts.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void sendMessage(q)}
                          className="text-left px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-800 border border-slate-200 hover:border-blue-200 rounded-lg transition-colors cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-xl px-4 py-3 ${
                          isUser
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-50 border border-slate-200 text-slate-800'
                        }`}
                      >
                        {isUser ? (
                          <p className="text-sm whitespace-pre-wrap leading-relaxed">
                            {msg.text}
                          </p>
                        ) : msg.text ? (
                          <SafeMessageBody text={msg.text} />
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                            <span>
                              {lang === 'bn'
                                ? 'সোর্স যাচাই করে উত্তর তৈরি হচ্ছে...'
                                : 'Reading sources and drafting answer...'}
                            </span>
                          </div>
                        )}
                      </div>

                      {!isUser && msg.text && !streaming && (
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 px-1.5 py-0.5 rounded cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              <span className="text-emerald-700">
                                {lang === 'bn' ? 'কপি হয়েছে' : 'Copied'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>{lang === 'bn' ? 'কপি করুন' : 'Copy'}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            {error && (
              <div className="mx-5 mb-2 px-3.5 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="p-4 border-t border-slate-200 bg-white flex items-end gap-2"
            >
              <textarea
                rows={2}
                maxLength={3500}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder={
                  lang === 'bn'
                    ? 'এই চ্যাপ্টার বা সোর্স নিয়ে প্রশ্ন লিখুন... (Enter চাপুন)'
                    : 'Ask a question about this chapter or source... (Press Enter)'
                }
                className="flex-1 px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600 resize-none"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="inline-flex items-center justify-center p-3 text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-40 rounded-lg transition-colors shrink-0 cursor-pointer"
                aria-label={lang === 'bn' ? 'পাঠান' : 'Send'}
              >
                {streaming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}
