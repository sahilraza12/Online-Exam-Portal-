import express from 'express';
import Exam from '../models/Exam.js';
import User from '../models/User.js';
import Submission from '../models/Submission.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';
import { sendExamScheduleEmail } from '../utils/mailer.js';

const router = express.Router();

const shuffleArray = (array) => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

// ==========================================
// ADMIN ROUTES
// ==========================================

// 1. Create Exam with Scheduled Window & Auto-Email Students
router.post('/create', protect, adminOnly, async (req, res) => {
  try {
    const {
      title,
      description,
      durationMinutes,
      maxWarnings,
      scheduledStartTime,
      scheduledEndTime,
      requireWebcam,
      questions,
    } = req.body;

    if (new Date(scheduledEndTime) <= new Date(scheduledStartTime)) {
      return res.status(400).json({ message: 'End time must be after start time' });
    }

    const exam = await Exam.create({
      title,
      description,
      durationMinutes,
      maxWarnings: maxWarnings || 3,
      scheduledStartTime: new Date(scheduledStartTime),
      scheduledEndTime: new Date(scheduledEndTime),
      requireWebcam: requireWebcam !== undefined ? requireWebcam : true,
      questions,
      createdBy: req.user._id,
    });

    // Send schedule & OTP login instructions to all registered students in background
    const students = await User.find({ role: 'student' }).select('email name');
    if (students.length > 0 && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      sendExamScheduleEmail(students, exam).catch((err) =>
        console.error('Exam Schedule Email Error:', err.message)
      );
    }

    res.status(201).json({
      message: `Exam scheduled & invite emails queued for ${students.length} students!`,
      exam,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create exam', error: error.message });
  }
});

// 2. Manual Route: Send / Resend Exam Schedule Emails Anytime
router.post('/:examId/send-invites', protect, adminOnly, async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.examId);
    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    const students = await User.find({ role: 'student' }).select('email name');
    if (students.length === 0) {
      return res.status(400).json({ message: 'No registered students found' });
    }

    await sendExamScheduleEmail(students, exam);
    res.json({ message: `Exam schedule & login instructions sent to ${students.length} students!` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to send invite emails', error: error.message });
  }
});

// 3. Update Questions or Schedule Anytime
router.put('/:examId/update', protect, adminOnly, async (req, res) => {
  try {
    const {
      title,
      description,
      durationMinutes,
      maxWarnings,
      scheduledStartTime,
      scheduledEndTime,
      requireWebcam,
      questions,
    } = req.body;

    const exam = await Exam.findById(req.params.examId);
    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    if (title) exam.title = title;
    if (description !== undefined) exam.description = description;
    if (durationMinutes) exam.durationMinutes = durationMinutes;
    if (maxWarnings) exam.maxWarnings = maxWarnings;
    if (scheduledStartTime) exam.scheduledStartTime = new Date(scheduledStartTime);
    if (scheduledEndTime) exam.scheduledEndTime = new Date(scheduledEndTime);
    if (requireWebcam !== undefined) exam.requireWebcam = requireWebcam;
    if (questions) exam.questions = questions;

    await exam.save();
    res.json({ message: 'Exam & questions updated successfully', exam });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update exam', error: error.message });
  }
});

// 4. Get All Exams for Admin
router.get('/admin/all', protect, adminOnly, async (req, res) => {
  try {
    const exams = await Exam.find().sort({ scheduledStartTime: -1 });
    res.json(exams);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching exams', error: error.message });
  }
});

// 5. Get Live Proctoring & Webcam Snapshots Report
router.get('/:examId/submissions', protect, adminOnly, async (req, res) => {
  try {
    const submissions = await Submission.find({ examId: req.params.examId })
      .populate('studentId', 'name email rollNo')
      .sort({ warningCount: -1, updatedAt: -1 });

    res.json(submissions);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching submissions', error: error.message });
  }
});

// 6. Manual Score Update by Admin (Descriptive/Text Answers review ke liye)
router.patch('/submissions/:submissionId/score', protect, adminOnly, async (req, res) => {
  try {
    const { score } = req.body;
    const submission = await Submission.findByIdAndUpdate(
      req.params.submissionId,
      { score: Number(score) },
      { new: true }
    );
    if (!submission) return res.status(404).json({ message: 'Submission not found' });
    res.json({ message: 'Score updated successfully', submission });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update score', error: error.message });
  }
});

// ==========================================
// STUDENT ROUTES (STRICT TIME-GATED)
// ==========================================

// 7. Get Upcoming & Live Exams (Questions HIDDEN until scheduledStartTime)
router.get('/active', protect, async (req, res) => {
  try {
    const now = new Date();
    const exams = await Exam.find({
      isPublished: true,
      scheduledEndTime: { $gt: now },
    })
      .select('-questions')
      .sort({ scheduledStartTime: 1 });

    const formatted = exams.map((ex) => {
      const start = new Date(ex.scheduledStartTime);
      const end = new Date(ex.scheduledEndTime);
      let windowStatus = 'LIVE';
      if (now < start) windowStatus = 'UPCOMING';
      else if (now > end) windowStatus = 'ENDED';

      return {
        ...ex.toObject(),
        windowStatus,
        serverTime: now,
      };
    });

    res.json(formatted);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching exams', error: error.message });
  }
});

// 8. Start Exam (Strictly blocked before scheduledStartTime & after scheduledEndTime)
router.post('/:examId/start', protect, async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.examId);
    if (!exam || !exam.isPublished) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    const now = new Date();
    const start = new Date(exam.scheduledStartTime);
    const end = new Date(exam.scheduledEndTime);

    if (now < start) {
      return res.status(403).json({
        message: `Exam has not started yet. Scheduled for ${start.toLocaleString()}`,
      });
    }
    if (now > end) {
      return res.status(403).json({ message: 'Exam window has already closed.' });
    }

    let submission = await Submission.findOne({
      examId: exam._id,
      studentId: req.user._id,
    });

    if (submission && submission.status !== 'IN_PROGRESS') {
      return res.status(403).json({
        message: `You cannot re-enter. Status: ${submission.status}`,
      });
    }

    if (!submission) {
      submission = await Submission.create({
        examId: exam._id,
        studentId: req.user._id,
        startedAt: now,
      });
    }

    const elapsedSeconds = Math.floor((now.getTime() - new Date(submission.startedAt).getTime()) / 1000);
    const durationRemaining = exam.durationMinutes * 60 - elapsedSeconds;
    const windowRemaining = Math.floor((end.getTime() - now.getTime()) / 1000);
    const remainingSeconds = Math.max(0, Math.min(durationRemaining, windowRemaining));

    const sanitizedQuestions = shuffleArray(exam.questions).map((q) => ({
      _id: q._id,
      questionType: q.questionType || 'MCQ',
      questionText: q.questionText,
      options: q.options || [],
      marks: q.marks,
      negativeMarks: q.negativeMarks,
    }));

    res.json({
      examTitle: exam.title,
      maxWarnings: exam.maxWarnings,
      requireWebcam: exam.requireWebcam,
      remainingSeconds,
      submission,
      questions: sanitizedQuestions,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to start exam', error: error.message });
  }
});

// 9. Auto-Save Answers (MCQ index ya Typed Text dono support)
router.put('/:examId/save-progress', protect, async (req, res) => {
  try {
    const { answers } = req.body;
    const submission = await Submission.findOne({
      examId: req.params.examId,
      studentId: req.user._id,
      status: 'IN_PROGRESS',
    });

    if (!submission) return res.status(400).json({ message: 'Active submission not found' });

    submission.answers = answers;
    await submission.save();
    res.json({ message: 'Progress saved' });
  } catch (error) {
    res.status(500).json({ message: 'Auto-save failed', error: error.message });
  }
});

// 10. Upload Periodic Webcam Snapshot
router.post('/:examId/snapshot', protect, async (req, res) => {
  try {
    const { imageBase64 } = req.body;
    await Submission.findOneAndUpdate(
      {
        examId: req.params.examId,
        studentId: req.user._id,
        status: 'IN_PROGRESS',
      },
      {
        latestSnapshot: imageBase64,
        lastSnapshotAt: new Date(),
      }
    );
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ message: 'Snapshot upload failed' });
  }
});

// 11. Log Cheating Violation
router.post('/:examId/violation', protect, async (req, res) => {
  try {
    const { reason } = req.body;
    const exam = await Exam.findById(req.params.examId);
    const submission = await Submission.findOne({
      examId: req.params.examId,
      studentId: req.user._id,
      status: 'IN_PROGRESS',
    });

    if (!submission || !exam) {
      return res.status(404).json({ message: 'Active session not found' });
    }

    submission.warningCount += 1;
    submission.violationLogs.push({ reason, timestamp: new Date() });

    let autoSubmitted = false;
    if (submission.warningCount >= exam.maxWarnings) {
      submission.status = 'DISQUALIFIED';
      submission.submittedAt = new Date();
      submission.score = calculateScore(exam, submission.answers);
      autoSubmitted = true;
    }

    await submission.save();

    res.json({
      warningCount: submission.warningCount,
      maxWarnings: exam.maxWarnings,
      autoSubmitted,
      status: submission.status,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to log violation', error: error.message });
  }
});

// 12. Final Submit
router.post('/:examId/submit', protect, async (req, res) => {
  try {
    const { answers, isAutoSubmit } = req.body;
    const exam = await Exam.findById(req.params.examId);
    const submission = await Submission.findOne({
      examId: req.params.examId,
      studentId: req.user._id,
    });

    if (!submission) return res.status(404).json({ message: 'Submission not found' });
    if (submission.status !== 'IN_PROGRESS') {
      return res.status(400).json({ message: 'Exam already submitted' });
    }

    if (answers) submission.answers = answers;
    submission.status = isAutoSubmit ? 'AUTO_SUBMITTED' : 'SUBMITTED';
    submission.submittedAt = new Date();
    submission.score = calculateScore(exam, submission.answers);

    await submission.save();

    res.json({
      message: 'Exam submitted successfully',
      score: submission.score,
      status: submission.status,
    });
  } catch (error) {
    res.status(500).json({ message: 'Submit failed', error: error.message });
  }
});

// Helper: Calculate Score for both MCQ and Direct Text Answers
function calculateScore(exam, answersMap) {
  let totalScore = 0;
  exam.questions.forEach((q) => {
    const submitted = answersMap.get(q._id.toString());
    if (submitted === undefined || submitted === null || submitted === '') return;

    if (q.questionType === 'TEXT') {
      const expected = (q.expectedTextAnswer || '').trim().toLowerCase();
      const studentAns = String(submitted).trim().toLowerCase();
      if (expected && studentAns === expected) {
        totalScore += q.marks;
      }
    } else {
      if (Number(submitted) === q.correctOptionIndex) {
        totalScore += q.marks;
      } else {
        totalScore -= q.negativeMarks;
      }
    }
  });
  return totalScore;
}

export default router;
