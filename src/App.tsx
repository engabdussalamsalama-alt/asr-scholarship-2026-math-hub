import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { DEFAULT_CONFIG } from './config/appConfig';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExamScreen } from './components/ExamScreen';
import { GuidePage } from './components/GuidePage';
import { AppFooter, AppHeader } from './components/HeaderFooter';
import { HomeScreen } from './components/HomeScreen';
import { PrivacyPage } from './components/PrivacyPage';
import { ResultDashboard } from './components/ResultDashboard';
import { RevisionAndNotebook } from './components/RevisionAndNotebook';
import { StudentAuthScreen } from './components/StudentAuthScreen';
import { StudentNotebookPage } from './components/StudentNotebookPage';
import { TeacherNotebookInbox } from './components/TeacherNotebookInbox';
import { TeacherSettingsAndCoverage } from './components/TeacherSettingsAndCoverage';
import { applyThemeToDocument } from './components/ThemeCustomizer';
import {
  auth,
  checkIsTeacherUser,
  fetchRecoveryAccountByKey,
  loadPublicConfigFromFirestore,
  loadStudentProfileFromFirestore,
  loadStudentResultsFromFirestore,
  loadTeacherEmailsFromFirestore,
  saveExamResultToFirestore,
  saveRecoveryAccount,
  signInTeacherGoogle,
  signOutAccount,
  testFirestoreConnection,
} from './services/firebase';
import {
  ActiveExamSession,
  AppConfig,
  AppView,
  ExamMode,
  ExamResultRecord,
  StudentProfile,
  ThemeSettings,
} from './types';
import { localCache } from './utils/storage';

function InnerApp() {
  const [authReady, setAuthReady] = useState(false);
  const [student, setStudent] = useState<StudentProfile | null>(() => localCache.getProfile());
  const [teacherEmail, setTeacherEmail] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState<AppView>('home');
  const [showPrivacyFromAuth, setShowPrivacyFromAuth] = useState(false);

  const [config, setConfig] = useState<AppConfig>(() => localCache.getConfig());
  const [theme, setTheme] = useState<ThemeSettings>(() => {
    const saved = localCache.getTheme();
    applyThemeToDocument(saved);
    return saved;
  });

  const [activeSession, setActiveSession] = useState<ActiveExamSession | null>(() =>
    localCache.getActiveExam()
  );
  const [results, setResults] = useState<ExamResultRecord[]>(() => localCache.getResults());
  const [latestResult, setLatestResult] = useState<ExamResultRecord | null>(
    () => localCache.getResults()[0] || null
  );

  const [masteredIds, setMasteredIds] = useState<string[]>(() => localCache.getMasteredIds());
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() =>
    localCache.getBookmarkIds()
  );
  const [notesMap, setNotesMap] = useState<Record<string, string>>(() => localCache.getNotes());
  const [storageWarning, setStorageWarning] = useState<string>('');
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  // Startup connection check & public config sync
  useEffect(() => {
    testFirestoreConnection();
    loadPublicConfigFromFirestore().then((remote) => {
      if (remote) {
        setConfig((prev) => {
          const remotePattern = remote.examPattern;
          const isLegacyPattern =
            remotePattern &&
            remotePattern.creativeKaMarks === '১' &&
            remotePattern.creativeKhaMarks === '২' &&
            remotePattern.creativeGaMarks === '৩';
          const merged: AppConfig = {
            ...prev,
            ...remote,
            examPattern: isLegacyPattern
              ? DEFAULT_CONFIG.examPattern
              : remotePattern || prev.examPattern,
          };
          localCache.setConfig(merged);
          return merged;
        });
      }
    });
  }, []);

  // Sync offline pending results when online + signed in (only items matching current uid)
  const flushPendingResults = useCallback(async (uid: string): Promise<{ remainingForUid: number }> => {
    const pending = localCache.getPendingResults();
    const myPending = pending.filter((item) => item.ownerUid === uid);
    if (myPending.length === 0) {
      return { remainingForUid: 0 };
    }
    if (!navigator.onLine) {
      return { remainingForUid: myPending.length };
    }

    const stillPending: ExamResultRecord[] = [];
    const syncedIds = new Set<string>();
    let remainingForUid = 0;
    const cachedProfile = localCache.getProfile();

    for (const item of pending) {
      if (item.ownerUid !== uid) {
        // Leave other users' pending results completely untouched
        stillPending.push(item);
        continue;
      }
      try {
        await saveExamResultToFirestore({
          ...item,
          uid,
          recoveryKey: item.recoveryKey || cachedProfile?.recoveryKey,
        });
        syncedIds.add(item.id);
      } catch {
        stillPending.push(item);
        remainingForUid += 1;
      }
    }

    localCache.setPendingResults(stillPending);
    if (syncedIds.size > 0) {
      setResults((prev) => {
        const updated = prev.map((r) =>
          syncedIds.has(r.id) ? { ...r, pendingSync: false } : r
        );
        localCache.setResults(updated);
        return updated;
      });
    }
    return { remainingForUid };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthReady(true);
      if (!user) return;

      const isTeacher = await checkIsTeacherUser(user);
      if (isTeacher && user.email) {
        setTeacherEmail(user.email);
        const emails = await loadTeacherEmailsFromFirestore();
        if (emails) {
          setConfig((prev) => ({ ...prev, teacherEmails: emails }));
        }
        return;
      }

      // Student session
      await flushPendingResults(user.uid);
      let activeProfile = localCache.getProfile();
      if (!activeProfile) {
        try {
          const remoteProfile = await loadStudentProfileFromFirestore(user.uid);
          if (remoteProfile) {
            localCache.setProfile(remoteProfile);
            setStudent(remoteProfile);
            activeProfile = remoteProfile;
          }
        } catch {
          // ignore if not registered yet
        }
      }

      if (activeProfile?.recoveryKey) {
        try {
          const remoteRecovery = await fetchRecoveryAccountByKey(activeProfile.recoveryKey);
          if (remoteRecovery) {
            setMasteredIds((prev) => {
              const merged = Array.from(new Set([...prev, ...remoteRecovery.masteredIds]));
              localCache.setMasteredIds(merged);
              return merged;
            });
            setBookmarkedIds((prev) => {
              const merged = Array.from(new Set([...prev, ...remoteRecovery.bookmarkedIds]));
              localCache.setBookmarkIds(merged);
              return merged;
            });
            setNotesMap((prev) => {
              const merged = { ...remoteRecovery.notesMap, ...prev };
              localCache.setNotes(merged);
              return merged;
            });
          }
        } catch {
          // ignore offline errors
        }
      }

      try {
        const remoteResults = await loadStudentResultsFromFirestore(
          user.uid,
          activeProfile?.recoveryKey
        );
        if (remoteResults.length > 0) {
          setResults((prev) => {
            const existingIds = new Set(remoteResults.map((r) => r.id));
            const localOnly = prev.filter((r) => !existingIds.has(r.id));
            const combined = [...remoteResults, ...localOnly]
              .sort((a, b) => (Date.parse(b.createdAtIso) || 0) - (Date.parse(a.createdAtIso) || 0))
              .slice(0, 50);
            localCache.setResults(combined);
            setLatestResult((currLatest) => currLatest || combined[0] || null);
            return combined;
          });
        }
      } catch {
        // ignore offline read errors
      }
    });
    return unsubscribe;
  }, [flushPendingResults]);

  useEffect(() => {
    const onOnline = () => {
      if (auth.currentUser) {
        flushPendingResults(auth.currentUser.uid);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushPendingResults]);

  const handleThemeChange = (next: ThemeSettings) => {
    setTheme(next);
    applyThemeToDocument(next);
    const res = localCache.setTheme(next);
    if (!res.ok && res.error) setStorageWarning(res.error);
  };

  // Wrong pool derived from results minus mastered
  const wrongPoolIds = useMemo(() => {
    const pool = new Set<string>();
    for (const r of results) {
      for (const qId of r.wrongQuestionIds || []) {
        if (!masteredIds.includes(qId)) {
          pool.add(qId);
        }
      }
    }
    return Array.from(pool);
  }, [results, masteredIds]);

  const syncRecovery = useCallback(
    async (
      nextMastered: string[],
      nextBookmarks: string[],
      nextNotes: Record<string, string>,
      nextResults: ExamResultRecord[]
    ) => {
      if (!student || !auth.currentUser) return;
      const best =
        nextResults.length > 0 ? Math.max(...nextResults.map((r) => r.percentage)) : 0;
      try {
        await saveRecoveryAccount(student.recoveryKey, {
          ownerUid: auth.currentUser.uid,
          displayName: student.name,
          masteredIds: nextMastered,
          bookmarkedIds: nextBookmarks,
          notesMap: nextNotes,
          attemptCount: nextResults.length,
          bestPercent: best,
        });
      } catch {
        // ignore background sync error when offline
      }
    },
    [student]
  );

  const handleStudentAuthenticated = (
    profile: StudentProfile,
    recovered?: {
      masteredIds: string[];
      bookmarkedIds: string[];
      notesMap: Record<string, string>;
      results?: ExamResultRecord[];
    }
  ) => {
    localCache.setProfile(profile);
    setStudent(profile);
    if (recovered) {
      setMasteredIds(recovered.masteredIds);
      setBookmarkedIds(recovered.bookmarkedIds);
      setNotesMap(recovered.notesMap);
      localCache.setMasteredIds(recovered.masteredIds);
      localCache.setBookmarkIds(recovered.bookmarkedIds);
      localCache.setNotes(recovered.notesMap);

      if (recovered.results && recovered.results.length > 0) {
        const sortedRecovered = [...recovered.results]
          .sort((a, b) => (Date.parse(b.createdAtIso) || 0) - (Date.parse(a.createdAtIso) || 0))
          .slice(0, 50);
        setResults(sortedRecovered);
        setLatestResult(sortedRecovered[0] || null);
        localCache.setResults(sortedRecovered);
      }
    }
    setCurrentView('home');
  };

  const handleTeacherAuthenticated = (email: string) => {
    setTeacherEmail(email);
    setCurrentView('teacher_settings');
  };

  const handleStartExam = (
    mode: ExamMode,
    title: string,
    questionIds: string[],
    durationMin: number,
    chapterId = 0,
    negMark = false
  ) => {
    const session: ActiveExamSession = {
      sessionId: `sess_${Date.now()}`,
      mode,
      title,
      chapterId,
      questionIds,
      answers: {},
      startedAtMs: Date.now(),
      durationMinutes: durationMin,
      remainingSeconds: durationMin * 60,
      negativeMarking: negMark,
      currentIndex: 0,
    };
    setActiveSession(session);
    localCache.setActiveExam(session);
    setCurrentView('exam');
  };

  const handleUpdateSession = useCallback((next: ActiveExamSession) => {
    setActiveSession(next);
    localCache.setActiveExam(next);
  }, []);

  const handleCompleteExam = useCallback(
    async (result: ExamResultRecord) => {
      localCache.clearActiveExam();
      setActiveSession(null);

      // Teacher preview mode: show result only on screen; do not save to Firestore, pending, or syncRecovery
      if (teacherEmail && !student) {
        setResults((prev) => [result, ...prev].slice(0, 50));
        setLatestResult(result);
        setCurrentView('result');
        return;
      }

      // Update bookmarks from session flags
      const flaggedFromSession = Object.values(result.answersSnapshot || {})
        .filter((a) => a.flaggedForReview)
        .map((a) => a.questionId);
      const nextBookmarks = Array.from(new Set([...bookmarkedIds, ...flaggedFromSession]));
      setBookmarkedIds(nextBookmarks);
      localCache.setBookmarkIds(nextBookmarks);

      // Update mastery list
      let nextMastered = [...masteredIds];
      if (result.examMode === 'wrong_revision' && result.questionIds) {
        const wrongSet = new Set(result.wrongQuestionIds);
        for (const qId of result.questionIds) {
          if (!wrongSet.has(qId) && !nextMastered.includes(qId)) {
            nextMastered.push(qId);
          }
        }
      } else {
        // If any previously mastered question was answered wrong again, remove from mastered
        const newlyWrong = new Set(result.wrongQuestionIds);
        nextMastered = nextMastered.filter((id) => !newlyWrong.has(id));
      }
      setMasteredIds(nextMastered);
      localCache.setMasteredIds(nextMastered);

      // Save result to Firestore or queue offline with ownerUid & recoveryKey
      const currentUid = auth.currentUser?.uid || student?.uid || result.uid;
      const activeRecoveryKey = student?.recoveryKey || localCache.getProfile()?.recoveryKey;
      let finalResult: ExamResultRecord = {
        ...result,
        uid: currentUid,
        recoveryKey: activeRecoveryKey,
      };
      if (auth.currentUser && navigator.onLine) {
        try {
          await saveExamResultToFirestore({
            ...finalResult,
            uid: auth.currentUser.uid,
          });
        } catch {
          finalResult = {
            ...finalResult,
            ownerUid: currentUid,
            pendingSync: true,
          };
          const pending = localCache.getPendingResults();
          localCache.setPendingResults([...pending, finalResult]);
        }
      } else {
        finalResult = {
          ...finalResult,
          ownerUid: currentUid,
          pendingSync: true,
        };
        const pending = localCache.getPendingResults();
        localCache.setPendingResults([...pending, finalResult]);
      }

      const nextResults = [finalResult, ...results].slice(0, 50);
      setResults(nextResults);
      setLatestResult(finalResult);
      localCache.setResults(nextResults);

      syncRecovery(nextMastered, nextBookmarks, notesMap, nextResults);
      setCurrentView('result');
    },
    [teacherEmail, student, bookmarkedIds, masteredIds, results, notesMap, syncRecovery]
  );

  const handleToggleMastered = (qId: string) => {
    const next = masteredIds.includes(qId)
      ? masteredIds.filter((id) => id !== qId)
      : [...masteredIds, qId];
    setMasteredIds(next);
    localCache.setMasteredIds(next);
    syncRecovery(next, bookmarkedIds, notesMap, results);
  };

  const handleToggleBookmark = (qId: string) => {
    const next = bookmarkedIds.includes(qId)
      ? bookmarkedIds.filter((id) => id !== qId)
      : [...bookmarkedIds, qId];
    setBookmarkedIds(next);
    localCache.setBookmarkIds(next);
    syncRecovery(masteredIds, next, notesMap, results);
  };

  const handleSaveNote = (qId: string, note: string) => {
    const next = { ...notesMap };
    if (note.trim()) {
      next[qId] = note.trim();
    } else {
      delete next[qId];
    }
    setNotesMap(next);
    localCache.setNotes(next);
    syncRecovery(masteredIds, bookmarkedIds, next, results);
  };

  const handleTeacherFooterClick = async () => {
    if (teacherEmail) {
      setCurrentView('teacher_settings');
      return;
    }
    const res = await signInTeacherGoogle();
    if (res.isTeacher && res.user?.email) {
      setTeacherEmail(res.user.email);
      setCurrentView('teacher_settings');
    } else if (res.errorMessage) {
      setStorageWarning(res.errorMessage);
    }
  };

  const performFinalLogout = async () => {
    await signOutAccount();
    localCache.clearStudentData();
    setResults([]);
    setMasteredIds([]);
    setBookmarkedIds([]);
    setNotesMap({});
    setLatestResult(null);
    setStudent(null);
    setTeacherEmail(null);
    setActiveSession(null);
    setStorageWarning('');
    setLogoutConfirmOpen(false);
    setCurrentView('home');
  };

  const handleLogout = async () => {
    const isTeacherPreview = Boolean(teacherEmail && !student);
    if (!isTeacherPreview) {
      let hasUnsynced = false;
      if (auth.currentUser) {
        const { remainingForUid } = await flushPendingResults(auth.currentUser.uid);
        hasUnsynced = remainingForUid > 0;
        if (!hasUnsynced && student?.uid && student.uid !== auth.currentUser.uid) {
          hasUnsynced = localCache
            .getPendingResults()
            .some((item) => item.ownerUid === student.uid);
        }
      } else if (student?.uid) {
        hasUnsynced = localCache
          .getPendingResults()
          .some((item) => item.ownerUid === student.uid);
      }

      if (hasUnsynced) {
        setLogoutConfirmOpen(true);
        return;
      }
    }

    await performFinalLogout();
  };

  // Effective profile for Teacher previewing student screens
  const effectiveProfile: StudentProfile = student || {
    uid: auth.currentUser?.uid || 'teacher_preview',
    name: teacherEmail ? 'শিক্ষক প্রিভিউ' : 'শিক্ষার্থী',
    mobile: '01700000000',
    school: 'এ এস আর একাডেমি',
    district: '',
    guardianConsent: true,
    class6Interest: false,
    pinHash: '',
    recoveryKey: '',
    createdAtIso: new Date().toISOString(),
  };

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200">
        <p className="text-lg font-bold">ASR বৃত্তি পরীক্ষা ২০২৬ – গণিত লার্নিং হাব লোড হচ্ছে...</p>
      </div>
    );
  }

  // If neither student nor teacher logged in -> show Privacy or Auth Screen
  if (!student && !teacherEmail) {
    if (showPrivacyFromAuth) {
      return <PrivacyPage onBack={() => setShowPrivacyFromAuth(false)} />;
    }
    return (
      <StudentAuthScreen
        onStudentAuthenticated={handleStudentAuthenticated}
        onTeacherAuthenticated={handleTeacherAuthenticated}
        onOpenPrivacy={() => setShowPrivacyFromAuth(true)}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <AppHeader
        currentView={currentView}
        onNavigate={setCurrentView}
        student={student}
        teacherEmail={teacherEmail}
        config={config}
        onLogout={handleLogout}
      />

      {storageWarning && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 w-full">
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 px-4 py-3 text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center justify-between gap-4">
            <span>{storageWarning}</span>
            <button
              type="button"
              onClick={() => setStorageWarning('')}
              className="text-xs underline font-bold"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {currentView === 'home' && (
          <HomeScreen
            profile={effectiveProfile}
            config={config}
            isTeacher={Boolean(teacherEmail)}
            theme={theme}
            onThemeChange={handleThemeChange}
            activeSession={activeSession}
            results={results}
            masteredIds={masteredIds}
            wrongPoolIds={wrongPoolIds}
            onStartExam={handleStartExam}
            onResumeExam={() => setCurrentView('exam')}
            onNavigate={setCurrentView}
          />
        )}

        {currentView === 'exam' && activeSession && (
          <ExamScreen
            session={activeSession}
            profile={effectiveProfile}
            examPattern={config.examPattern}
            onUpdateSession={handleUpdateSession}
            onCompleteExam={handleCompleteExam}
            onExitExam={() => setCurrentView('home')}
          />
        )}

        {currentView === 'result' && (
          <ResultDashboard
            result={latestResult}
            allResults={results}
            profile={effectiveProfile}
            config={config}
            onNavigate={setCurrentView}
            onStartWrongDrill={() => {
              const ids =
                latestResult?.wrongQuestionIds?.length
                  ? latestResult.wrongQuestionIds
                  : wrongPoolIds;
              if (ids.length > 0) {
                handleStartExam(
                  'wrong_revision',
                  'ভুল-সংশোধন অনুশীলন',
                  ids,
                  Math.max(15, ids.length * 2),
                  0,
                  false
                );
              }
            }}
          />
        )}

        {(currentView === 'revision' || currentView === 'notebook') && (
          <RevisionAndNotebook
            initialTab={currentView}
            latestResult={latestResult}
            wrongPoolIds={wrongPoolIds}
            masteredIds={masteredIds}
            bookmarkedIds={bookmarkedIds}
            notesMap={notesMap}
            onToggleMastered={handleToggleMastered}
            onToggleBookmark={handleToggleBookmark}
            onSaveNote={handleSaveNote}
            onStartWrongDrill={(ids) =>
              handleStartExam(
                'wrong_revision',
                'ভুল-সংশোধন অনুশীলন',
                ids,
                Math.max(15, ids.length * 2),
                0,
                false
              )
            }
          />
        )}

        {currentView === 'my_notebooks' && (
          <StudentNotebookPage
            profile={effectiveProfile}
            examPattern={config.examPattern}
            isTeacherPreview={Boolean(teacherEmail && !student)}
            onBackHome={() => setCurrentView('home')}
            onStartWrongDrill={(wrongIds) => {
              if (wrongIds.length > 0) {
                handleStartExam(
                  'wrong_revision',
                  'খাতার ভুল-সংশোধন অনুশীলন',
                  wrongIds,
                  Math.max(15, wrongIds.length * 3),
                  0,
                  false
                );
              }
            }}
          />
        )}

        {currentView === 'guide' && <GuidePage onBack={() => setCurrentView('home')} />}

        {currentView === 'privacy' && <PrivacyPage onBack={() => setCurrentView('home')} />}

        {(currentView === 'teacher_settings' || currentView === 'coverage_report') &&
          teacherEmail && (
            <TeacherSettingsAndCoverage
              teacherEmail={teacherEmail}
              config={config}
              onSaveConfig={(next) => {
                setConfig(next);
                localCache.setConfig(next);
              }}
              onBackHome={() => setCurrentView('home')}
              onOpenInbox={() => setCurrentView('teacher_inbox')}
            />
          )}

        {currentView === 'teacher_inbox' && teacherEmail && (
          <TeacherNotebookInbox
            teacherEmail={teacherEmail}
            examPattern={config.examPattern}
            onBackHome={() => setCurrentView('home')}
            onOpenSettings={() => setCurrentView('teacher_settings')}
          />
        )}
      </main>

      <AppFooter
        config={config}
        onNavigate={setCurrentView}
        onTeacherClick={handleTeacherFooterClick}
        onLogout={handleLogout}
        isTeacher={Boolean(teacherEmail)}
      />

      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <h2
              id="logout-confirm-title"
              className="text-lg font-bold text-rose-700 dark:text-rose-400"
            >
              সতর্কতা: ফলাফল এখনও সিঙ্ক হয়নি
            </h2>
            <p className="text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed">
              ফলাফল এখনও জমা হয়নি, ইন্টারনেটে এসে আগে সিঙ্ক করো, নইলে ফলাফল হারাবে
            </p>
            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="tap-target rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                বাতিল করো
              </button>
              <button
                type="button"
                onClick={performFinalLogout}
                className="tap-target rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-sm font-bold text-white"
              >
                তবুও লগআউট করো
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <InnerApp />
    </ErrorBoundary>
  );
}
