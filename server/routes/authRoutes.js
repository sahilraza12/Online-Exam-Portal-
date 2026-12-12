import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Exam from '../models/Exam.js';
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

    const existingUser = await User.findOne({ email: cleanEmail });
    if (existingUser) {
      return res.status(400).json({ message: 'Email already registered' });
    }

    const plainPassword = String(password || rollNo).trim();
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(plainPassword, salt);

    const user = await User.create({
      name: name.trim(),
      email: cleanEmail,
      rollNo: role === 'admin' ? undefined : String(rollNo).trim(),
      password: hashedPassword,
      role: role || 'student',
    });

    if (user.role === 'student' && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      const latestExam = await Exam.findOne({ isPublished: true }).sort({ scheduledStartTime: -1 });
      sendStudentCredentialsEmails(
        [{ name: user.name, email: user.email, rollNo: user.rollNo, plainPassword }],
        latestExam
      ).catch((err) => console.error('Credential Mail Error:', err.message));
    }

    res.status(201).json({
      message: 'Student registered & login credentials sent via email',
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
    });
  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
});

// Bulk CSV upload + automatic Email/Password delivery to all 200 students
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

    // Send individual credentials + latest scheduled exam info to uploaded students
    if (process.env.EMAIL_USER && process.env.EMAIL_PASS) {
      const latestExam = await Exam.findOne({ isPublished: true }).sort({ scheduledStartTime: -1 });
      sendStudentCredentialsEmails(plainList, latestExam).catch((err) =>
        console.error('Bulk Credential Mail Error:', err.message)
      );
    }

    res.status(201).json({
      message: `${insertedCount} new students registered & credentials emailed to ${plainList.length} candidates!`,
    });
  } catch (error) {
    res.status(500).json({ message: 'Bulk registration failed', error: error.message });
  }
});

// Login for Single Admin & Admin-Registered Students
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const cleanEmail = email?.toLowerCase().trim();

    const user = await User.findOne({ email: cleanEmail });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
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
