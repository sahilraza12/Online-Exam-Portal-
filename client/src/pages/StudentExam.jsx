import { useEffect, useState, useCallback, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import socket from '../utils/socket';
import useExamProctoring from '../hooks/useExamProctoring';
import {
  AlertTriangle,
  Clock,
  LogOut,
  Maximize,
  ShieldAlert,
  CheckCircle2,
  Camera,
  CalendarClock,
  Mic,
  RefreshCw,
  X,
  ArrowRight,
  Timer,
} from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';

export default function StudentExam() {
  const { user, logout } = useAuth();
  const [availableExams, setAvailableExams] = useState([]);
  const [nowTime, setNowTime] = useState(Date.now());
  const [activeExam, setActiveExam] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [enableQuestionTimer, setEnableQuestionTimer] = useState(false);
  const [questionSecondsLeft, setQuestionSecondsLeft] = useState(0);
  const [maxWarnings, setMaxWarnings] = useState(3);
  const [examResult, setExamResult] = useState(null);
  const [publishedResults, setPublishedResults] = useState([]);

  // Pre-Exam Camera & Mic Hardware Check State
  const [hardwareExam, setHardwareExam] = useState(null);
  const [camPassed, setCamPassed] = useState(false);
  const [micPassed, setMicPassed] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [hwError, setHwError] = useState('');
  const [testingHardware, setTestingHardware] = useState(false);
  const [startingExam, setStartingExam] = useState(false);

  const videoRef = useRef(null);
  const previewVideoRef = useRef(null);
  const streamRef = useRef(null);
  const previewStreamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const submittingRef = useRef(false);
  const serverOffsetRef = useRef(0);

  const fetchExams = useCallback(async () => {
    try {
      const { data } = await api.get('/exams/active');
      if (data?.[0]?.serverTime) {
        serverOffsetRef.current = new Date(data[0].serverTime).getTime() - Date.now();
        setNowTime(Date.now() + serverOffsetRef.current);
      }
      setAvailableExams(data);
    } catch (err) {
      console.error(err);
    }

    try {
      const resultResponse = await api.get('/exams/results');
      setPublishedResults(resultResponse.data);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    fetchExams();
    const clock = setInterval(
      () => setNowTime(Date.now() + serverOffsetRef.current),
      1000
    );
    const refreshExams = setInterval(fetchExams, 30000);
    return () => {
      clearInterval(clock);
      clearInterval(refreshExams);
    };
  }, [fetchExams]);

  const stopHardwarePreview = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((track) => track.stop());
      previewStreamRef.current = null;
    }
  }, []);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  // Run Live Camera + Microphone Diagnostic Test
  const runHardwareCheck = useCallback(async () => {
    stopHardwarePreview();
    setHwError('');
    setCamPassed(false);
    setMicPassed(false);
    setMicLevel(0);
    setTestingHardware(true);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 320, height: 240, facingMode: 'user' },
        audio: true,
      });
      previewStreamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack || videoTrack.readyState !== 'live') {
        throw new Error('Camera feed is not active.');
      }

      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = stream;
        await previewVideoRef.current.play().catch(() => {});
      }
      setCamPassed(true);

      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack || audioTrack.readyState !== 'live') {
        throw new Error('Microphone is not detected or muted.');
      }

      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      const audioCtx = new AudioContextClass();
      audioCtxRef.current = audioCtx;
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const monitorAudio = () => {
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((sum, val) => sum + val, 0) / dataArray.length;
        const normalized = Math.min(100, Math.round((avg / 60) * 100));
        setMicLevel(normalized);

        if (avg > 6) {
          setMicPassed(true);
        }
        rafRef.current = requestAnimationFrame(monitorAudio);
      };

      monitorAudio();
    } catch (err) {
      setHwError(
        err.name === 'NotAllowedError'
          ? 'Camera & Microphone permission denied. Please allow both in your browser address bar and click Retry.'
          : err.message || 'Unable to access Camera or Microphone. Connect both devices and retry.'
      );
    } finally {
      setTestingHardware(false);
    }
  }, [stopHardwarePreview]);

  const openHardwareGate = (exam) => {
    setHardwareExam(exam);
  };

  const closeHardwareGate = () => {
    stopHardwarePreview();
    setHardwareExam(null);
    setCamPassed(false);
    setMicPassed(false);
    setMicLevel(0);
    setHwError('');
  };

  useEffect(() => {
    if (hardwareExam) {
      runHardwareCheck();
    }
    return () => stopHardwarePreview();
  }, [hardwareExam, runHardwareCheck, stopHardwarePreview]);

  const handleSubmitExam = useCallback(
    async (isAutoSubmit = false) => {
      if (!activeExam || submittingRef.current) return;
      submittingRef.current = true;
      try {
        const { data } = await api.post(`/exams/${activeExam._id}/submit`, {
          answers,
          isAutoSubmit,
        });
        stopWebcam();
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        }
        socket.disconnect();
        setExamResult(data);
        setActiveExam(null);
      } catch (err) {
        submittingRef.current = false;
        alert(err.response?.data?.message || 'Submission failed');
      }
    },
    [activeExam, answers, stopWebcam]
  );

  const handleDisqualified = useCallback(async () => {
    stopWebcam();
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    socket.disconnect();
    setExamResult({
      status: 'DISQUALIFIED',
      message: 'Maximum proctoring warnings exceeded. Exam auto-locked.',
    });
    setActiveExam(null);
  }, [stopWebcam]);

  const {
    warningCount,
    warningBanner,
    setWarningBanner,
    isFullscreen,
    enterFullscreen,
  } = useExamProctoring({
    examId: activeExam?._id,
    student: user,
    isExamActive: Boolean(activeExam),
    onDisqualified: handleDisqualified,
  });

  // Proceeds ONLY after Camera & Mic checks pass
  const startExamAfterHardwarePass = async () => {
    if (!hardwareExam || !camPassed || !micPassed) return;
    const exam = hardwareExam;

    try {
      setStartingExam(true);
      submittingRef.current = false;
      stopHardwarePreview();

      if (exam.requireWebcam) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: 320, height: 240, facingMode: 'user' },
            audio: true,
          });
          streamRef.current = stream;

          const videoTrack = stream.getVideoTracks()[0];
          if (videoTrack) {
            videoTrack.onended = () => {
              alert('Camera disconnected or blocked! This violation has been logged.');
              api
                .post(`/exams/${exam._id}/violation`, {
                  reason: 'Webcam disconnected or blocked during exam',
                })
                .catch(() => {});
            };
          }

          const audioTrack = stream.getAudioTracks()[0];
          if (audioTrack) {
            audioTrack.onended = () => {
              alert('Microphone disconnected or muted! This violation has been logged.');
              api
                .post(`/exams/${exam._id}/violation`, {
                  reason: 'Microphone disconnected during exam',
                })
                .catch(() => {});
            };
          }
        } catch {
          alert('Camera & Microphone access is mandatory for this exam.');
          setStartingExam(false);
          return;
        }
      }

      await enterFullscreen();
      const { data } = await api.post(`/exams/${exam._id}/start`);

      const loadedQuestions = data.questions || [];
      const perQuestionMode = Boolean(data.enableQuestionTimer);

      setHardwareExam(null);
      setActiveExam(exam);
      setQuestions(loadedQuestions);
      setCurrentIdx(0);
      setSecondsLeft(data.remainingSeconds);
      setEnableQuestionTimer(perQuestionMode);
      if (perQuestionMode && loadedQuestions.length > 0) {
        setQuestionSecondsLeft(loadedQuestions[0].timeLimitSeconds || 30);
      }
      setMaxWarnings(data.maxWarnings);
      setAnswers(data.submission.answers || {});

      socket.connect();
      socket.emit('join_exam', {
        studentId: user.id,
        name: user.name,
        examId: exam._id,
      });

      socket.on(`terminate_${user.id}`, () => {
        alert('Admin has force-terminated your exam!');
        handleSubmitExam(true);
      });
    } catch (err) {
      stopWebcam();
      alert(err.response?.data?.message || 'Unable to start exam');
    } finally {
      setStartingExam(false);
    }
  };

  // Initialize Per-Question Timer whenever currentIdx changes
  useEffect(() => {
    if (!activeExam || !enableQuestionTimer || questions.length === 0) return;
    const qLimit = questions[currentIdx]?.timeLimitSeconds || 30;
    setQuestionSecondsLeft(qLimit);
  }, [activeExam, enableQuestionTimer, currentIdx, questions]);

  // Countdown tick for Per-Question Timer (Auto-Next & Auto-Submit on last question)
  useEffect(() => {
    if (!activeExam || !enableQuestionTimer || questions.length === 0) return;

    if (questionSecondsLeft <= 0) {
      if (currentIdx < questions.length - 1) {
        setCurrentIdx((prev) => prev + 1);
      } else {
        handleSubmitExam(true);
      }
      return;
    }

    const qTimer = setInterval(() => {
      setQuestionSecondsLeft((prev) => prev - 1);
    }, 1000);

    return () => clearInterval(qTimer);
  }, [
    activeExam,
    enableQuestionTimer,
    questionSecondsLeft,
    currentIdx,
    questions.length,
    handleSubmitExam,
  ]);

  useEffect(() => {
    if (!activeExam || !streamRef.current) return;

    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.srcObject = streamRef.current;
      videoEl.play().catch((err) => console.error('Video play error:', err));
    }

    const captureSnapshot = () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      const canvas = document.createElement('canvas');
      canvas.width = 240;
      canvas.height = 180;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const imageBase64 = canvas.toDataURL('image/jpeg', 0.5);
      api.post(`/exams/${activeExam._id}/snapshot`, { imageBase64 }).catch(() => {});
    };

    const initialSnap = setTimeout(captureSnapshot, 3000);
    const snapInterval = setInterval(captureSnapshot, 25000);

    return () => {
      clearTimeout(initialSnap);
      clearInterval(snapInterval);
    };
  }, [activeExam, questions.length]);

  useEffect(() => {
    return () => {
      stopWebcam();
      stopHardwarePreview();
    };
  }, [stopWebcam, stopHardwarePreview]);

  useEffect(() => {
    if (!activeExam) return;
    if (secondsLeft <= 0) {
      handleSubmitExam(true);
      return;
    }
    const timer = setInterval(() => setSecondsLeft((prev) => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [activeExam, secondsLeft, handleSubmitExam]);

  useEffect(() => {
    if (!activeExam) return;
    const autoSave = setInterval(() => {
      api.put(`/exams/${activeExam._id}/save-progress`, { answers }).catch(() => {});
    }, 20000);
    return () => clearInterval(autoSave);
  }, [activeExam, answers]);

  const handleAnswerChange = (questionId, value) => {
    const updated = { ...answers, [questionId]: value };
    setAnswers(updated);
    api.put(`/exams/${activeExam._id}/save-progress`, { answers: updated }).catch(() => {});
  };

  const formatTime = (secs) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0
      ? `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const formatISTDateTime = (date) =>
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(date));

  const formatISTTime = (date) =>
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(date));

  if (examResult) {
    const isDisqualified = examResult.status === 'DISQUALIFIED';
    return (
      <div className="portal-shell student-shell flex items-center justify-center p-4">
        <ThemeToggle className="theme-toggle-floating" />
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center">
          {isDisqualified ? (
            <ShieldAlert className="mx-auto text-red-500 mb-4" size={56} />
          ) : (
            <CheckCircle2 className="mx-auto text-emerald-500 mb-4" size={56} />
          )}
          <h2 className="text-2xl font-bold mb-2">
            {isDisqualified ? 'Exam Disqualified' : 'Exam Submitted'}
          </h2>
          <p className="text-slate-400 text-sm mb-4">
            {examResult.message ||
              (isDisqualified
                ? 'You have been removed from this examination.'
                : 'Your exam was submitted successfully. The result will be available from the administrator.')}
          </p>
          <button
            onClick={() => {
              setExamResult(null);
              fetchExams();
            }}
            className="w-full bg-indigo-600 hover:bg-indigo-500 py-2.5 rounded-lg font-medium cursor-pointer"
          >
            Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  if (activeExam && questions.length > 0) {
    const currentQ = questions[currentIdx];

    return (
      <div className="portal-shell student-shell select-none flex flex-col">
        {!isFullscreen && (
          <div className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col items-center justify-center p-6 text-center">
            <AlertTriangle className="text-amber-500 mb-4" size={60} />
            <h2 className="text-2xl font-bold mb-2">Fullscreen Mode Required</h2>
            <p className="text-slate-400 max-w-md mb-6">
              Exiting fullscreen counts as a proctoring violation. Return immediately.
            </p>
            <button
              onClick={enterFullscreen}
              className="flex items-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-6 py-3 rounded-xl cursor-pointer"
            >
              <Maximize size={20} /> Re-enter Fullscreen
            </button>
          </div>
        )}

        <header className="portal-header exam-header border-b border-slate-800 px-4 py-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-bold text-lg">{activeExam.title}</h1>
            <p className="text-xs text-slate-400">
              {user.name} ({user.rollNo})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ThemeToggle />
            <div
              className={`px-3 py-1.5 rounded-lg text-sm font-semibold flex items-center gap-2 ${
                warningCount > 0
                  ? 'bg-red-500/20 text-red-400 border border-red-500/40'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              <AlertTriangle size={16} />
              Warnings: {warningCount} / {maxWarnings}
            </div>

            <div className="px-4 py-1.5 bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 rounded-lg font-mono font-bold flex items-center gap-2">
              <Clock size={16} />
              {formatTime(secondsLeft)}
            </div>

            <button
              onClick={() => {
                if (window.confirm('Submit your exam now?')) handleSubmitExam(false);
              }}
              className="bg-emerald-600 hover:bg-emerald-500 px-4 py-1.5 rounded-lg text-sm font-semibold cursor-pointer"
            >
              Submit Exam
            </button>
          </div>
        </header>

        {warningBanner && (
          <div className="bg-red-600 text-white px-6 py-2.5 text-sm font-medium flex items-center justify-between">
            <span>
              PROCTORING ALERT ({warningCount}/{maxWarnings}): {warningBanner}
            </span>
            <button onClick={() => setWarningBanner(null)} className="underline text-xs cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 grid grid-cols-1 lg:grid-cols-4 gap-6 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          <div className="exam-question-card lg:col-span-3 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 mb-4">
                <span>
                  Question {currentIdx + 1} of {questions.length}{' '}
                  <span className="ml-2 px-2 py-0.5 rounded bg-slate-800 text-indigo-300">
                    {currentQ.questionType === 'TEXT' ? 'Typed Answer' : 'MCQ'}
                  </span>
                </span>

                <div className="flex items-center gap-3">
                  {enableQuestionTimer && (
                    <span
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono font-bold ${
                        questionSecondsLeft <= 10
                          ? 'bg-red-500/20 text-red-300 border border-red-500/40 animate-pulse'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      <Timer size={13} /> Q-Time: {questionSecondsLeft}s
                    </span>
                  )}
                  <span>
                    +{currentQ.marks} Marks{' '}
                    {currentQ.questionType !== 'TEXT' && `| -${currentQ.negativeMarks} Negative`}
                  </span>
                </div>
              </div>

              <h2 className="text-xl font-medium mb-6 leading-relaxed">{currentQ.questionText}</h2>

              {currentQ.questionType === 'TEXT' ? (
                <div className="space-y-2">
                  <label className="block text-xs text-slate-400">
                    Type your answer below (Copy-Paste is disabled):
                  </label>
                  <textarea
                    rows={6}
                    placeholder="Write your answer clearly here..."
                    className="w-full bg-slate-950 border border-slate-700 focus:border-indigo-500 rounded-xl p-4 text-sm text-white focus:outline-none select-text"
                    value={answers[currentQ._id] || ''}
                    onChange={(e) => handleAnswerChange(currentQ._id, e.target.value)}
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  {currentQ.options.map((opt, idx) => {
                    const isSelected = answers[currentQ._id] === idx;
                    return (
                      <button
                        key={idx}
                        onClick={() => handleAnswerChange(currentQ._id, idx)}
                        className={`w-full text-left p-4 rounded-xl border transition cursor-pointer flex items-center gap-3 ${
                          isSelected
                            ? 'bg-indigo-600/20 border-indigo-500 text-white'
                            : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <span className="w-7 h-7 rounded-full border border-slate-600 flex items-center justify-center text-xs font-bold">
                          {String.fromCharCode(65 + idx)}
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-between mt-8 pt-4 border-t border-slate-800">
              <button
                disabled={currentIdx === 0 || enableQuestionTimer}
                onClick={() => setCurrentIdx((i) => i - 1)}
                title={enableQuestionTimer ? 'Disabled when Per-Question Timer is active' : ''}
                className="px-5 py-2 bg-slate-800 rounded-lg text-sm disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                disabled={currentIdx === questions.length - 1}
                onClick={() => setCurrentIdx((i) => i + 1)}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-medium disabled:opacity-40 cursor-pointer"
              >
                Next Question
              </button>
            </div>
          </div>

          <div className="exam-sidebar space-y-4">
            {activeExam.requireWebcam && (
              <div className="exam-sidebar-card bg-slate-900 border border-slate-800 rounded-2xl p-3">
                <div className="flex items-center justify-between text-xs text-emerald-400 mb-2">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <Camera size={14} /> Cam &amp; Mic Proctoring Active
                  </span>
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                </div>
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full h-36 object-cover rounded-xl bg-slate-950 border border-slate-800 scale-x-[-1]"
                />
              </div>
            )}

            <div className="exam-sidebar-card bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-semibold text-slate-300">Question Palette</h3>
                {enableQuestionTimer && (
                  <span className="text-[11px] text-amber-400">Timed Order</span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-2">
                {questions.map((q, idx) => {
                  const ans = answers[q._id];
                  const answered = ans !== undefined && ans !== null && String(ans).trim() !== '';
                  const isLockedByTimer = enableQuestionTimer && idx !== currentIdx;
                  return (
                    <button
                      key={q._id}
                      disabled={isLockedByTimer}
                      onClick={() => setCurrentIdx(idx)}
                      className={`h-10 rounded-lg text-sm font-semibold ${
                        isLockedByTimer ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                      } ${
                        currentIdx === idx
                          ? 'ring-2 ring-indigo-400 bg-indigo-600 text-white'
                          : answered
                          ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40'
                          : 'bg-slate-950 text-slate-400 border border-slate-800'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="portal-shell student-shell p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto">
        <header className="portal-header student-header -mx-4 -mt-4 mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-5 py-4 sm:-mx-6 sm:-mt-6 sm:px-7 lg:-mx-8 lg:-mt-8 lg:px-9">
          <div className="flex items-center gap-3">
            <img
              src="/ieclogonew-1.jpeg"
              alt="IEC University"
              className="h-12 w-auto rounded-xl border border-white/10 bg-white p-1 object-contain"
            />
            <div>
              <p className="text-sm font-semibold">IEC UNIVERSITY</p>
              <p className="text-xs text-slate-400">Student portal</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <button
              onClick={logout}
              className="flex items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-800/80 px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              <LogOut size={16} /> Logout
            </button>
          </div>
        </header>

        <section className="portal-hero student-hero mb-7 flex flex-wrap items-end justify-between gap-6 p-6 sm:p-8">
          <div className="relative z-10">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-indigo-200">
              Your learning space
            </p>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Welcome, {user?.name}</h1>
            <p className="mt-2 text-sm text-slate-300">
              Roll No: {user?.rollNo || 'N/A'} <span className="mx-2 text-slate-500">·</span>
              Check your schedule and get exam-ready.
            </p>
          </div>
          <div className="portal-stat relative z-10">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Available exams</p>
            <p className="mt-1 text-2xl font-bold text-white">{availableExams.length}</p>
          </div>
        </section>

        {publishedResults.length > 0 && (
          <section className="mb-7">
            <div className="mb-4">
              <h2 className="text-lg font-semibold">Published Results</h2>
              <p className="mt-1 text-sm text-slate-400">Results shared by your administrator</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {publishedResults.map((result) => (
                <div
                  key={result._id}
                  className="rounded-2xl border border-indigo-500/20 bg-slate-900 p-5 flex items-center justify-between gap-4"
                >
                  <div>
                    <h3 className="font-semibold">{result.examTitle}</h3>
                    <p className="mt-1 text-xs text-slate-400">
                      Published · {result.submittedAt ? formatISTDateTime(result.submittedAt) : 'Recently'}
                    </p>
                  </div>
                  <div className="shrink-0 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-center">
                    <p className="text-[10px] uppercase tracking-wide text-emerald-300">Marks</p>
                    <p className="text-2xl font-bold text-emerald-300">{result.score}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="mb-4">
          <h2 className="text-lg font-semibold">Your exams</h2>
          <p className="mt-1 text-sm text-slate-400">Scheduled assessments and live exam windows</p>
        </div>

        <div className="grid gap-4">
          {availableExams.length === 0 ? (
            <div className="student-empty rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
              <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-slate-800 text-slate-300">
                <CalendarClock size={22} />
              </div>
              <h3 className="font-semibold">You’re all caught up</h3>
              <p className="mt-1 text-sm text-slate-400">
                No scheduled exams are assigned to you right now. Check back soon.
              </p>
            </div>
          ) : (
            availableExams.map((exam) => {
              const startMs = new Date(exam.scheduledStartTime).getTime();
              const endMs = new Date(exam.scheduledEndTime).getTime();
              const isLive = nowTime >= startMs && nowTime <= endMs;
              const isUpcoming = nowTime < startMs;
              const isEnded = nowTime > endMs;
              const secsUntilStart = Math.max(0, Math.floor((startMs - nowTime) / 1000));

              return (
                <div
                  key={exam._id}
                  className="portal-exam-card student-exam-card bg-slate-900 border border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-lg font-bold tracking-tight">{exam.title}</h3>
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                          isLive
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : isEnded
                              ? 'bg-red-500/20 text-red-400'
                              : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {isLive ? 'LIVE NOW' : isEnded ? 'WINDOW CLOSED' : 'SCHEDULED'}
                      </span>
                      {exam.enableQuestionTimer && (
                        <span className="text-xs px-2.5 py-0.5 rounded-full font-semibold bg-indigo-500/20 text-indigo-300">
                          Per-Question Timed
                        </span>
                      )}
                    </div>
                    <p className="text-slate-400 text-sm mt-2">
                      {exam.description || 'Review your exam details and get ready to begin.'}
                    </p>
                    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-400 mt-4">
                      <span className="flex items-center gap-1">
                        <CalendarClock size={14} />
                        Window: {formatISTDateTime(exam.scheduledStartTime)} –{' '}
                        {formatISTTime(exam.scheduledEndTime)}
                      </span>
                      <span>Duration: {exam.durationMinutes} mins</span>
                    </div>
                  </div>

                  {isLive ? (
                    <button
                      onClick={() => openHardwareGate(exam)}
                      className="bg-indigo-600 hover:bg-indigo-500 px-5 py-3 rounded-xl font-semibold text-sm shadow-lg shadow-indigo-950/30 cursor-pointer"
                    >
                      Start Proctored Exam
                    </button>
                  ) : isUpcoming ? (
                    <div className="bg-slate-950/70 border border-slate-800 px-4 py-3 rounded-xl text-xs text-amber-300 font-mono">
                      Unlocks in: {formatTime(secsUntilStart)}
                    </div>
                  ) : isEnded ? (
                    <div className="bg-slate-950/70 border border-slate-800 px-4 py-3 rounded-xl text-xs text-red-300">
                      Exam window closed
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* PRE-EXAM CAMERA & MICROPHONE VERIFICATION GATE MODAL */}
      {hardwareExam && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-lg w-full p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                  Pre-Exam Hardware Verification
                </p>
                <h3 className="text-xl font-bold text-white mt-1">Camera &amp; Microphone Check</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Both Camera and Microphone must pass before you can enter the exam.
                </p>
              </div>
              <button
                onClick={closeHardwareGate}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {hwError && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-300">
                {hwError}
              </div>
            )}

            <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 aspect-video flex items-center justify-center">
              <video
                ref={previewVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover scale-x-[-1]"
              />
              {!camPassed && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/85 text-slate-400 text-xs gap-2">
                  <Camera size={28} className="text-slate-500" />
                  <span>{testingHardware ? 'Initializing camera...' : 'Waiting for camera feed'}</span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 px-4 py-3">
                <div className="flex items-center gap-3">
                  <Camera size={18} className={camPassed ? 'text-emerald-400' : 'text-slate-400'} />
                  <div>
                    <p className="text-sm font-medium text-white">Webcam Feed</p>
                    <p className="text-xs text-slate-400">Keep your face clearly visible</p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                    camPassed
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                  }`}
                >
                  {camPassed ? 'PASSED' : 'CHECKING'}
                </span>
              </div>

              <div className="rounded-xl bg-slate-950 border border-slate-800 px-4 py-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Mic size={18} className={micPassed ? 'text-emerald-400' : 'text-slate-400'} />
                    <div>
                      <p className="text-sm font-medium text-white">Microphone Input</p>
                      <p className="text-xs text-slate-400">
                        {micPassed
                          ? 'Audio input verified'
                          : 'Speak "Hello" aloud to verify your mic'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                      micPassed
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {micPassed ? 'PASSED' : 'SPEAK TO TEST'}
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      micPassed ? 'bg-emerald-400' : 'bg-indigo-500'
                    }`}
                    style={{ width: `${Math.max(4, micLevel)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={runHardwareCheck}
                disabled={testingHardware}
                className="flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={14} className={testingHardware ? 'animate-spin' : ''} />
                Retry Check
              </button>

              <button
                type="button"
                onClick={startExamAfterHardwarePass}
                disabled={!camPassed || !micPassed || startingExam}
                className="flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {startingExam ? 'Starting Exam...' : 'Enter Fullscreen & Begin Exam'}
                {!startingExam && <ArrowRight size={16} />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
