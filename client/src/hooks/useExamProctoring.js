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
      if (now - lastViolationTime.current < 1500) return;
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

    const handleVisibilityChange = () => {
      if (document.hidden) {
        recordViolation('Switched browser tab or minimized window');
      }
    };

    const handleWindowBlur = () => {
      recordViolation('Window focus lost (Alt+Tab or external app clicked)');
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
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('contextmenu', preventMouseActions);
    document.addEventListener('copy', preventMouseActions);
    document.addEventListener('paste', preventMouseActions);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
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
