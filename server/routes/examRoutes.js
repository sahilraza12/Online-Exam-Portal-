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

// Helper: Format Date strictly in IST
const formatIST = (date) =>
  new Date(date).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' IST';

// ==========================================
// ADMIN ROUTES
// ==========================================

// 1. Create Exam with Selective Students (Max 200) & Optional Per-Question Timer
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
      enableQuestionTimer,
      assignedStudents,
      questions,
    } = req.body;

    if (new Date(scheduledEndTime) <= new Date(scheduledStartTime)) {
      return res.status(400).json({ message: 'End time must be after start time' });
    }

    const selectedIds = Array.isArray(assignedStudents) ? assignedStudents.slice(0, 200) : [];
    if (selectedIds.length === 0) {
      return res.status(400).json({ message: 'Please select at least 1 student (up to 200 max).' });
    }

    const exam = await Exam.create({
      title,
      description,
      durationMinutes,
      maxWarnings: maxWarnings || 3,
      scheduledStartTime: new Date(scheduledStartTime),
      scheduledEndTime: new Date(scheduledEndTime),
      requireWebcam: requireWebcam !== undefined ? requireWebcam : true,
      enableQuestionTimer: Boolean(enableQuestionTimer),
      assignedStudents: selectedIds,
      questions,
      createdBy: req.user._id,
    });

    // Send schedule email in background (prevents 30s Axios timeout)
    const targetStudents = await User.find({
      _id: { $in: selectedIds },
      role: 'student',
    }).select('email name rollNo');

    let mailStatus = '';
    if (targetStudents.length > 0 && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      sendExamScheduleEmail(targetStudents, exam).catch((err) => {
        console.error('Background Exam Schedule Email Error:', err.message);
      });
      mailStatus = ` & invite emails queued for ${targetStudents.length} selected students!`;
    } else if (targetStudents.length > 0) {
      mailStatus = ' (Exam published, but invite emails were not sent because email delivery is not configured.)';
    } else {
      mailStatus = ' (Exam published, but no assigned student accounts were found, so no invite emails were sent.)';
    }

    res.status(201).json({
      message: `Exam scheduled for ${targetStudents.length} students${mailStatus}`,
      exam,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to create exam', error: error.message });
  }
});

// 2. Manual Route: Send / Resend Exam Schedule Emails ONLY to Assigned Students (Background)
router.post('/:examId/send-invites', protect, adminOnly, async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.examId);
    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    const query =
      exam.assignedStudents && exam.assignedStudents.length > 0
        ? { _id: { $in: exam.assignedStudents }, role: 'student' }
        : { role: 'student' };

    const students = await User.find(query).select('email name rollNo');
    if (students.length === 0) {
      return res.status(400).json({ message: 'No assigned students found for this exam' });
    }

    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      return res.status(400).json({ message: 'Email delivery is not configured on server' });
    }

    sendExamScheduleEmail(students, exam).catch((err) => {
      console.error('Background Resend Invite Error:', err.message);
    });

    res.json({
      message: `Exam schedule & login instructions queued for ${students.length} assigned students!`,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to send invite emails', error: error.message });
  }
});

// 3. Update Questions, Schedule, Timer, or Assigned Students Anytime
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
      enableQuestionTimer,
      assignedStudents,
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
    if (enableQuestionTimer !== undefined) exam.enableQuestionTimer = Boolean(enableQuestionTimer);
    if (Array.isArray(assignedStudents)) exam.assignedStudents = assignedStudents.slice(0, 200);
    if (questions) exam.questions = questions;

    await exam.save();
    res.json({ message: 'Exam, questions & assigned students updated successfully', exam });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update exam', error: error.message });
  }
});

// 4. Delete Exam & Associated Submissions
router.delete('/:examId', protect, adminOnly, async (req, res) => {
  try {
    const exam = await Exam.findByIdAndDelete(req.params.examId);
    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    await Submission.deleteMany({ examId: req.params.examId });
    res.json({ message: `Exam "${exam.title}" deleted successfully` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete exam', error: error.message });
  }
});

// 5. Get All Exams for Admin
router.get('/admin/all', protect, adminOnly, async (req, res) => {
  try {
    const exams = await Exam.find().sort({ scheduledStartTime: -1 });
    res.json(exams);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching exams', error: error.message });
  }
});

// 6. Get Live Proctoring & Webcam Snapshots Report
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

// 7. Manual score update by admin for descriptive/text answers
router.patch('/submissions/:submissionId/score', protect, adminOnly, async (req, res) => {
  try {
    const { score } = req.body;
    const submission = await Submission.findByIdAndUpdate(
      req.params.submissionId,
      { score: Number(score), scorePublished: true },
      { new: true }
    );
    if (!submission) return res.status(404).json({ message: 'Submission not found' });
    res.json({ message: 'Score updated successfully', submission });
  } catch (error) {
    res.status(500).json({ message: 'Failed to update score', error: error.message });
  }
});

// ==========================================
// STUDENT ROUTES (STRICT TIME & ACCESS GATED)
// ==========================================

// 8. Get Upcoming & Live Exams (Admin sees all, Students see assigned exams)
router.get('/active', protect, async (req, res) => {
  try {
    const now = new Date();
    const isAdmin = req.user.role === 'admin';

    const query = isAdmin
      ? { isPublished: true }
      : {
          isPublished: true,
          $or: [
            { assignedStudents: req.user._id },
            { assignedStudents: { $exists: false } },
            { assignedStudents: { $size: 0 } },
          ],
        };

    const exams = await Exam.find(query)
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
        serverTime: now.toISOString(),
        scheduledStartIST: formatIST(start),
        scheduledEndIST: formatIST(end),
      };
    });

    res.json(formatted);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching exams', error: error.message });
  }
});

// 8A. Published Results ONLY (Unpublished marks remain hidden from students)
router.get('/results', protect, async (req, res) => {
  try {
    const results = await Submission.find({
      studentId: req.user._id,
      scorePublished: true,
    })
      .populate('examId', 'title scheduledEndTime')
      .sort({ submittedAt: -1 });

    res.json(
      results.map((submission) => ({
        _id: submission._id,
        examTitle: submission.examId?.title || 'Exam',
        score: submission.score,
        status: submission.status,
        submittedAt: submission.submittedAt,
      }))
    );
  } catch (error) {
    res.status(500).json({ message: 'Failed to load published results' });
  }
});

// 9. Start Exam (Admin bypass enabled, strict IST time check for students)
router.post('/:examId/start', protect, async (req, res) => {
  try {
    const exam = await Exam.findById(req.params.examId);
    if (!exam || !exam.isPublished) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    const isAdmin = req.user.role === 'admin';

    if (
      !isAdmin &&
      exam.assignedStudents &&
      exam.assignedStudents.length > 0 &&
      !exam.assignedStudents.some((id) => id.toString() === req.user._id.toString())
    ) {
      return res.status(403).json({ message: 'You are not assigned to this exam.' });
    }

    const now = new Date();
    const start = new Date(exam.scheduledStartTime);
    const end = new Date(exam.scheduledEndTime);

    if (!isAdmin && now < start) {
      return res.status(403).json({
        message: `Exam has not started yet. Scheduled for ${formatIST(start)}`,
      });
    }
    if (!isAdmin && now > end) {
      return res.status(403).json({ message: 'Exam window has already closed.' });
    }

    let submission = await Submission.findOne({
      examId: exam._id,
      studentId: req.user._id,
    });

    if (!isAdmin && submission && submission.status !== 'IN_PROGRESS') {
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

    const elapsedSeconds = Math.floor(
      (now.getTime() - new Date(submission.startedAt).getTime()) / 1000
    );
    const durationRemaining = exam.durationMinutes * 60 - elapsedSeconds;
    const windowRemaining = Math.floor((end.getTime() - now.getTime()) / 1000);
    const remainingSeconds = isAdmin
      ? exam.durationMinutes * 60
      : Math.max(0, Math.min(durationRemaining, windowRemaining));

    const sanitizedQuestions = shuffleArray(exam.questions).map((q) => ({
      _id: q._id,
      questionType: q.questionType || 'MCQ',
      questionText: q.questionText,
      options: q.options || [],
      marks: q.marks,
      negativeMarks: q.negativeMarks,
      timeLimitSeconds: q.timeLimitSeconds || 0,
    }));

    res.json({
      examTitle: exam.title,
      maxWarnings: exam.maxWarnings,
      requireWebcam: exam.requireWebcam,
      enableQuestionTimer: Boolean(exam.enableQuestionTimer),
      remainingSeconds,
      serverTime: now.toISOString(),
      submission,
      questions: sanitizedQuestions,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to start exam', error: error.message });
  }
});

// 10. Auto-save answers (supports MCQ indexes and typed text)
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

// 11. Upload Periodic Webcam Snapshot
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

// 12. Log Cheating Violation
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

// 13. Final Submit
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
