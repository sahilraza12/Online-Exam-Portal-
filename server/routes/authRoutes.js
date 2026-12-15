import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Exam from '../models/Exam.js';
import Submission from '../models/Submission.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';
import { sendStudentCredentialsEmails } from '../utils/mailer.js';

const router = express.Router();

const generateToken = (id, role) => {
  return jwt.sign({ id, role }, process.env.JWT_SECRET, { expiresIn: '12h' });
};

// Admin-only single student registration (Public self-registration disabled)
router.post('/register', protect, adminOnly, async (req, res) => {
  try {
    const { name, email, rollNo, password, role } = req.body;
    const cleanEmail = email.toLowerCase().trim();
    const cleanRollNo = role === 'admin' ? undefined : String(rollNo || '').trim();

    const existingUser = await User.findOne({
      $or: [
        { email: cleanEmail },
        ...(cleanRollNo ? [{ rollNo: cleanRollNo }] : []),
      ],
    });

    if (existingUser) {
      const field = existingUser.email === cleanEmail ? 'Email' : 'Roll No';
      return res.status(400).json({ message: `${field} is already registered` });
    }

    const plainPassword = String(password || cleanRollNo).trim();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(plainPassword, salt);

    const user = await User.create({
      name: name.trim(),
      email: cleanEmail,
      rollNo: cleanRollNo,
      password: hashedPassword,
      role: role || 'student',
    });

    let mailNote = '';
    if (user.role === 'student') {
      if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
        try {
          const latestExam = await Exam.findOne({
            isPublished: true,
            assignedStudents: user._id,
          }).sort({ scheduledStartTime: -1 });

          const mailRes = await sendStudentCredentialsEmails(
            [{ name: user.name, email: user.email, rollNo: user.rollNo, plainPassword }],
            latestExam
          );

          if (mailRes.sent > 0) {
            mailNote = ' & login credentials sent via email!';
          } else if (mailRes.errors?.length > 0) {
            mailNote = ` (Registered, but email failed: ${mailRes.errors[0]})`;
          } else {
            mailNote = ' (Registered; dummy domain skipped for email)';
          }
        } catch (err) {
          console.error('Credential Mail Error:', err.message);
          mailNote = ` (Registered, but email failed: ${err.message})`;
        }
      } else {
        mailNote = ' (Registered; EMAIL_USER/EMAIL_PASS not configured on server)';
      }
    }

    res.status(201).json({
      message: `Student registered${mailNote}`,
      user: {
        _id: user._id,
        id: user._id,
        name: user.name,
        email: user.email,
        rollNo: user.rollNo,
        role: user.role,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Bulk CSV upload + automatic Email/Password delivery
router.post('/bulk-register', protect, adminOnly, async (req, res) => {
  try {
    const { students } = req.body;
    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({ message: 'Students array is required' });
    }

    const salt = await bcrypt.genSalt(10);
    const plainList = [];
    const prepared = await Promise.all(
      students.map(async (s) => {
        const cleanEmail = s.email.toLowerCase().trim();
        const plainPassword = String(s.password || s.rollNo).trim();
        plainList.push({
          name: s.name.trim(),
          email: cleanEmail,
          rollNo: String(s.rollNo).trim(),
          plainPassword,
        });
        return {
          name: s.name.trim(),
          email: cleanEmail,
          rollNo: String(s.rollNo).trim(),
          password: await bcrypt.hash(plainPassword, salt),
          role: 'student',
        };
      })
    );

    let insertedCount = 0;
    try {
      const inserted = await User.insertMany(prepared, { ordered: false });
      insertedCount = inserted.length;
    } catch (bulkErr) {
      insertedCount = bulkErr.insertedDocs?.length || 0;
    }

    let mailSummary = '';
    if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      try {
        const mailRes = await sendStudentCredentialsEmails(plainList, null);
        mailSummary = ` | Emails sent: ${mailRes.sent}${mailRes.failed ? `, Failed: ${mailRes.failed}` : ''}`;
      } catch (err) {
        console.error('Bulk Credential Mail Error:', err.message);
        mailSummary = ` | Email error: ${err.message}`;
      }
    }

    res.status(201).json({
      message: `${insertedCount} new students registered${mailSummary}`,
    });
  } catch (error) {
    res.status(500).json({ message: 'Bulk registration failed', error: error.message });
  }
});

// Get All Registered Students for Admin (List + Selective Exam Assignment)
router.get('/students', protect, adminOnly, async (req, res) => {
  try {
    const students = await User.find({ role: 'student' })
      .select('name email rollNo createdAt')
      .sort({ rollNo: 1, createdAt: -1 });
    res.json(students);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch students', error: error.message });
  }
});

// Delete a Student (Admin only)
router.delete('/students/:studentId', protect, adminOnly, async (req, res) => {
  try {
    const student = await User.findOneAndDelete({
      _id: req.params.studentId,
      role: 'student',
    });
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }

    await Submission.deleteMany({ studentId: student._id });
    await Exam.updateMany(
      { assignedStudents: student._id },
      { $pull: { assignedStudents: student._id } }
    );

    res.json({ message: `Student ${student.name} (${student.rollNo}) deleted` });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete student', error: error.message });
  }
});

// Login for Single Admin & Admin-Registered Students (Supports Password OR Roll No for students)
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const cleanEmail = email?.toLowerCase().trim();
    const cleanInput = String(password || '').trim();

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    const isPasswordMatch = await bcrypt.compare(cleanInput, user.password);
    const isRollNoMatch =
      user.role === 'student' &&
      user.rollNo &&
      cleanInput.toLowerCase() === String(user.rollNo).trim().toLowerCase();

    if (!isPasswordMatch && !isRollNoMatch) {
      return res.status(401).json({ message: 'Invalid email or password / Roll No' });
    }

    const token = generateToken(user._id, user.role);
    user.activeSessionToken = token;
    await user.save();

    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        rollNo: user.rollNo,
        role: user.role,
      },
    });
  } catch (error) {
    res.status(500).json({ message: 'Login error', error: error.message });
  }
});

router.get('/me', protect, (req, res) => {
  res.json(req.user);
});

export default router;
