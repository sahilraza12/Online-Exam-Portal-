import { useEffect, useRef, useState, useCallback } from 'react';
import api from '../utils/api';
import socket from '../utils/socket';

export default function useExamProctoring({
  examId,
  student,
  isExamActive,
  initialWarnings = 0,
  onDisqualified,
}) {
  const [warningCount, setWarningCount] = useState(initialWarnings);
  const [warningBanner, setWarningBanner] = useState(null);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));

  const lastViolationTime = useRef(0);
  const examStartTime = useRef(0);
  const blurTimeoutRef = useRef(null);

  const enterFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      setIsFullscreen(true);
    } catch (err) {
      console.error('Fullscreen request denied:', err);
    }
  }, []);

  const recordViolation = useCallback(
    async (reason) => {
      if (!isExamActive) return;

      const now = Date.now();
      // Ignore false triggers during initial 3-second fullscreen/camera setup
      if (now - examStartTime.current < 3000) return;
      if (now - lastViolationTime.current < 2000) return;
      lastViolationTime.current = now;

      setWarningBanner(reason);

      try {
        const { data } = await api.post(`/exams/${examId}/violation`, { reason });
        setWarningCount(data.warningCount);

        socket.emit('cheating_alert', {
          studentId: student.id,
          name: student.name,
          examId,
          warningCount: data.warningCount,
          reason,
        });

        if (data.autoSubmitted) {
          onDisqualified();
        }
      } catch (err) {
        console.error('Error logging violation:', err);
      }
    },
    [examId, student, isExamActive, onDisqualified]
  );

  useEffect(() => {
    if (!isExamActive) return;

    examStartTime.current = Date.now();

    const clearBlurTimer = () => {
      if (blurTimeoutRef.current) {
        clearTimeout(blurTimeoutRef.current);
        blurTimeoutRef.current = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearBlurTimer();
        recordViolation('Switched browser tab or minimized window');
      }
    };

    const handleWindowBlur = () => {
      clearBlurTimer();
      // Wait 2 seconds before logging focus loss to prevent false warnings from brief popups/notifications
      blurTimeoutRef.current = setTimeout(() => {
        if (!document.hasFocus() && !document.hidden) {
          recordViolation('Window focus lost (Alt+Tab or external app clicked)');
        }
      }, 2000);
    };

    const handleWindowFocus = () => {
      clearBlurTimer();
    };

    const handleFullscreenChange = () => {
      const full = Boolean(document.fullscreenElement);
      setIsFullscreen(full);
      if (!full) {
        recordViolation('Exited full-screen mode');
      }
    };

    const preventMouseActions = (e) => e.preventDefault();

    const handleKeyDown = (e) => {
      if (
        (e.ctrlKey && ['c', 'v', 'x', 'a', 'u', 's', 'p'].includes(e.key.toLowerCase())) ||
        (e.ctrlKey && e.shiftKey && ['i', 'j', 'c'].includes(e.key.toLowerCase())) ||
        e.key === 'F12'
      ) {
        e.preventDefault();
        recordViolation(`Blocked shortcut used (${e.key})`);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('contextmenu', preventMouseActions);
    document.addEventListener('copy', preventMouseActions);
    document.addEventListener('paste', preventMouseActions);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      clearBlurTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('contextmenu', preventMouseActions);
      document.removeEventListener('copy', preventMouseActions);
      document.removeEventListener('paste', preventMouseActions);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExamActive, recordViolation]);

  return {
    warningCount,
    warningBanner,
    setWarningBanner,
    isFullscreen,
    enterFullscreen,
  };
}
