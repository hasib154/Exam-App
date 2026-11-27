import { useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2, LogOut, Globe, ChevronDown, Download, BrainCircuit, Clock } from 'lucide-react';
import {
  auth,
  signOutUser,
  subscribeSubjects,
  subscribeChapters,
  subscribeMaterials,
  subscribeExamAttempts,
  subscribeMistakes,
} from './lib/firebase';
import type {
  Subject,
  Chapter,
  Material,
  ExamAttempt,
  Mistake,
  UILanguage,
  ActiveExamSession,
  ExamType,
} from './types';
import { usePWAInstall } from './hooks/usePWAInstall';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthLanding } from './components/AuthLanding';
import { DashboardView } from './components/DashboardView';
import { SubjectsWorkspace } from './components/SubjectsWorkspace';
import { ExamSetupAndRunner } from './components/ExamSetupAndRunner';
import { TakeTestWithGemini } from './components/TakeTestWithGemini';
import { AiStudyChatDrawer, type ChatPrefillRequest } from './components/AiStudyChatDrawer';
import { SharedImportModal } from './components/SharedImportModal';
import { HistoryView } from './components/HistoryView';
import { MistakeBankView } from './components/MistakeBankView';

type ActiveTab = 'dashboard' | 'subjects' | 'exam' | 'history' | 'mistakes';
type ExamSubMode = 'gemini_live' | 'timed';

function AppShell() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [lang, setLang] = useState<UILanguage>('bn');
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [subjectsResetSignal, setSubjectsResetSignal] = useState(0);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  // Firestore real-time state
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [mistakes, setMistakes] = useState<Mistake[]>([]);
  const [dbError, setDbError] = useState<string | null>(null);

  // Exam launch handoff state
  const [examSubMode, setExamSubMode] = useState<ExamSubMode>('timed');
  const [preselectedSubjectId, setPreselectedSubjectId] = useState<string | null>(null);
  const [preselectedChapterId, setPreselectedChapterId] = useState<string | null>(null);
  const [preselectedExamType, setPreselectedExamType] = useState<ExamType | null>(null);
  const [externalSession, setExternalSession] = useState<ActiveExamSession | null>(null);

  // Persistent AI Study Chatbox drawer state
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<ChatPrefillRequest | null>(null);

  const { isInstallable, isInstalled, install } = usePWAInstall();
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Attach owner-scoped Firestore listeners strictly after auth is ready and user is signed in
  useEffect(() => {
    if (!authReady || !user) {
      setSubjects([]);
      setChapters([]);
      setMaterials([]);
      setAttempts([]);
      setMistakes([]);
      return;
    }

    setDbError(null);
    const onErr = (err: Error) => {
      setDbError(err.message);
    };

    const unsubSubs = subscribeSubjects(user.uid, setSubjects, onErr);
    const unsubChs = subscribeChapters(user.uid, setChapters, onErr);
    const unsubMats = subscribeMaterials(user.uid, setMaterials, onErr);
    const unsubAtts = subscribeExamAttempts(user.uid, setAttempts, onErr);
    const unsubMis = subscribeMistakes(user.uid, setMistakes, onErr);

    return () => {
      unsubSubs();
      unsubChs();
      unsubMats();
      unsubAtts();
      unsubMis();
    };
  }, [authReady, user]);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const toggleLanguage = () => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'));

  const handleStartExamForSubject = (
    subId: string,
    chId?: string,
    mode?: ExamType,
  ) => {
    setPreselectedSubjectId(subId);
    setPreselectedChapterId(chId || null);
    setPreselectedExamType(mode || null);
    setExternalSession(null);
    setExamSubMode('timed');
    setActiveTab('exam');
  };

  const handleStartGeminiLiveTest = (subId: string, chId?: string) => {
    setPreselectedSubjectId(subId);
    setPreselectedChapterId(chId || null);
    setExternalSession(null);
    setExamSubMode('gemini_live');
    setActiveTab('exam');
  };

  const handleAskAiChat = (subId?: string, chId?: string, prompt?: string) => {
    setChatPrefill({
      id: Date.now(),
      subjectId: subId,
      chapterId: chId,
      prompt,
    });
    setChatOpen(true);
  };

  const handleLaunchRevisionExam = (session: ActiveExamSession) => {
    setExternalSession(session);
    setExamSubMode('timed');
    setActiveTab('exam');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 text-blue-700 animate-spin" />
          <span>{lang === 'bn' ? 'লোড হচ্ছে...' : 'Loading workspace...'}</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthLanding lang={lang} onToggleLang={toggleLanguage} />;
  }

  const pendingMistakes = mistakes.filter((m) => m.status === 'needs_review').length;

  // Strictly 5 concise single-line nav links
  const navItems: Array<{ id: ActiveTab; label: string }> = [
    {
      id: 'dashboard',
      label: lang === 'bn' ? 'ড্যাশবোর্ড' : 'Dashboard',
    },
    {
      id: 'subjects',
      label: lang === 'bn' ? 'বিষয় ও চ্যাপ্টার' : 'Subjects',
    },
    {
      id: 'exam',
      label: lang === 'bn' ? 'পরীক্ষা দিন' : 'Exams',
    },
    {
      id: 'history',
      label: lang === 'bn' ? 'ইতিহাস' : 'History',
    },
    {
      id: 'mistakes',
      label:
        lang === 'bn'
          ? pendingMistakes > 0
            ? `ভুল রিভিউ (${pendingMistakes})`
            : 'ভুল রিভিউ'
          : pendingMistakes > 0
            ? `Mistakes (${pendingMistakes})`
            : 'Mistakes',
    },
  ];

  const displayName = user.displayName || user.email?.split('@')[0] || 'Student';

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Top Bar Contract: strictly 3 zones separated by gap-8 */}
      <header className="w-full bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark element */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lang === 'bn' ? 'প্রস্তুতি' : 'Prostuti'}
          </button>

          {/* Zone 2: 5 clean single-line text navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'subjects') {
                      setSubjectsResetSignal((n) => n + 1);
                    }
                    setActiveTab(item.id);
                  }}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-blue-700 text-blue-700 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary account control */}
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAccountMenuOpen((o) => !o)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="max-w-[120px] truncate">{displayName}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-40">
                <div className="px-4 py-2.5 border-b border-slate-100">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {displayName}
                  </p>
                  {user.email && (
                    <p className="text-xs text-slate-500 truncate mt-0.5">{user.email}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    toggleLanguage();
                    setAccountMenuOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-slate-500" />
                  <span>{lang === 'bn' ? 'Switch to English' : 'বাংলা ভাষা চালু করুন'}</span>
                </button>
                {isInstallable && !isInstalled && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      void install();
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-blue-700 hover:bg-blue-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'bn'
                        ? 'অ্যাপ ইনস্টল (Samsung Share)'
                        : 'Install App (Note Share)'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    void signOutUser();
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium text-red-700 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'লগআউট' : 'Sign Out'}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav className="md:hidden border-t border-slate-100 px-4 flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'subjects') {
                    setSubjectsResetSignal((n) => n + 1);
                  }
                  setActiveTab(item.id);
                }}
                className={`px-3 py-3 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-blue-700 text-blue-700 font-semibold'
                    : 'border-transparent text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8">
        {dbError && (
          <div className="mb-6 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg break-words">
            {dbError}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            lang={lang}
            subjects={subjects}
            chapters={chapters}
            attempts={attempts}
            mistakes={mistakes}
            onStartExam={handleStartExamForSubject}
            onStartGeminiLiveTest={handleStartGeminiLiveTest}
            onGoToSubjects={() => {
              setSubjectsResetSignal((n) => n + 1);
              setActiveTab('subjects');
            }}
            onGoToMistakes={() => setActiveTab('mistakes')}
          />
        )}

        {activeTab === 'subjects' && (
          <SubjectsWorkspace
            lang={lang}
            ownerId={user.uid}
            subjects={subjects}
            chapters={chapters}
            materials={materials}
            attempts={attempts}
            resetSignal={subjectsResetSignal}
            onStartExamForSubject={handleStartExamForSubject}
            onStartGeminiLiveTest={handleStartGeminiLiveTest}
            onAskAiChat={handleAskAiChat}
          />
        )}

        {activeTab === 'exam' && (
          <div className="space-y-6">
            {!externalSession && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExamSubMode('gemini_live')}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      examSubMode === 'gemini_live'
                        ? 'bg-indigo-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <BrainCircuit className="w-4 h-4" />
                    <span>
                      {lang === 'bn'
                        ? 'টেক টেস্ট উইথ জেমিনি (রিয়েল-টাইম)'
                        : 'Take Test with Gemini (Live)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamSubMode('timed')}
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      examSubMode === 'timed'
                        ? 'bg-blue-700 text-white shadow-sm'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Clock className="w-4 h-4" />
                    <span>
                      {lang === 'bn'
                        ? 'নির্ধারিত সময়ের পূর্ণাঙ্গ পরীক্ষা'
                        : 'Full Timed Exam (MCQ / Written / Viva)'}
                    </span>
                  </button>
                </div>
                <p className="text-xs text-slate-500 px-2 hidden sm:block">
                  {examSubMode === 'gemini_live'
                    ? lang === 'bn'
                      ? 'প্রতিটি প্রশ্নের তাৎক্ষণিক মূল্যায়ন, হিন্ট ও ফিডব্যাক'
                      : 'Live question generation, hints & instant coaching'
                    : lang === 'bn'
                      ? 'MCQ (৫০–৬০), কুইজ (৩০–৫০), রিটেন সেট ও মৌখিক পরীক্ষা'
                      : 'MCQ (50–60), Quiz (30–50), Written Sets & Oral Viva'}
                </p>
              </div>
            )}

            {examSubMode === 'gemini_live' && !externalSession ? (
              <TakeTestWithGemini
                lang={lang}
                ownerId={user.uid}
                subjects={subjects}
                chapters={chapters}
                materials={materials}
                preselectedSubjectId={preselectedSubjectId}
                preselectedChapterId={preselectedChapterId}
                onOpenMistakes={() => setActiveTab('mistakes')}
                onGoToSubjects={() => setActiveTab('subjects')}
                onAskAiChat={(subId, chId, prompt) => handleAskAiChat(subId, chId, prompt)}
              />
            ) : (
              <ExamSetupAndRunner
                lang={lang}
                ownerId={user.uid}
                subjects={subjects}
                chapters={chapters}
                materials={materials}
                attempts={attempts}
                preselectedSubjectId={preselectedSubjectId}
                preselectedChapterId={preselectedChapterId}
                preselectedExamType={preselectedExamType}
                externalSession={externalSession}
                onClearExternalSession={() => setExternalSession(null)}
                onOpenMistakes={() => setActiveTab('mistakes')}
                onGoToSubjects={() => setActiveTab('subjects')}
              />
            )}
          </div>
        )}

        {activeTab === 'history' && (
          <HistoryView
            lang={lang}
            attempts={attempts}
            subjects={subjects}
            onStartNewExam={() => setActiveTab('exam')}
            onOpenMistakes={() => setActiveTab('mistakes')}
          />
        )}

        {activeTab === 'mistakes' && (
          <MistakeBankView
            lang={lang}
            mistakes={mistakes}
            subjects={subjects}
            onLaunchRevisionExam={handleLaunchRevisionExam}
          />
        )}
      </main>

      {/* Persistent Context-Grounded AI Study Chatbox Drawer */}
      <AiStudyChatDrawer
        lang={lang}
        subjects={subjects}
        chapters={chapters}
        materials={materials}
        open={chatOpen}
        onOpenChange={setChatOpen}
        prefillRequest={chatPrefill}
      />

      {/* Incoming Samsung Notes / OS Share Target Import Modal */}
      <SharedImportModal
        lang={lang}
        ownerId={user.uid}
        subjects={subjects}
        chapters={chapters}
        onImported={() => {
          setSubjectsResetSignal((n) => n + 1);
          setActiveTab('subjects');
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
