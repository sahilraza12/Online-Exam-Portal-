import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import User from './models/User.js';
import Exam from './models/Exam.js';

dotenv.config();

const seedDatabase = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      authSource: process.env.MONGO_AUTH_SOURCE || 'admin',
    });
    console.log('Connected to MongoDB for seeding...');

    // Purana test data clean karein (optional)
    await User.deleteMany({});
    await Exam.deleteMany({});

    const salt = await bcrypt.genSalt(10);
    const adminPassword = await bcrypt.hash('admin123', salt);
    const studentPassword = await bcrypt.hash('password123', salt);

    // 1. Create Admin
    const admin = await User.create({
      name: 'Exam Controller Admin',
      email: 'admin@exam.com',
      password: adminPassword,
      role: 'admin',
    });

    // 2. Generate 200 Students
    const students = [];
    for (let i = 1; i <= 200; i++) {
      const roll = `2339${String(i).padStart(3, '0')}`;
      students.push({
        name: `Student ${i}`,
        email: `student${i}@college.edu`,
        rollNo: roll,
        password: studentPassword,
        role: 'student',
      });
    }
    await User.insertMany(students);
    console.log('200 Students created (Password: password123)');

    // 3. Create 1 Live Scheduled Exam (Abhi se 2 hours tak open)
    const now = new Date();
    const twoHoursLater = new Date(now.getTime() + 2 * 60 * 60 * 1000);

    await Exam.create({
      title: 'B.Tech CSE Final Assessment (200-Batch)',
      description: 'Fullscreen & Webcam mandatory. 3 tab-switch warnings will auto-disqualify.',
      durationMinutes: 45,
      maxWarnings: 3,
      scheduledStartTime: now,
      scheduledEndTime: twoHoursLater,
      requireWebcam: true,
      createdBy: admin._id,
      questions: [
        {
          questionText: 'Which data structure uses LIFO (Last In First Out) principle?',
          options: ['Queue', 'Stack', 'Linked List', 'Binary Tree'],
          correctOptionIndex: 1,
          marks: 2,
          negativeMarks: 0.5,
        },
        {
          questionText: 'What is the worst-case time complexity of QuickSort?',
          options: ['O(n log n)', 'O(n)', 'O(n^2)', 'O(log n)'],
          correctOptionIndex: 2,
          marks: 2,
          negativeMarks: 0.5,
        },
        {
          questionText: 'Which HTTP status code represents "Forbidden" access?',
          options: ['401', '403', '404', '500'],
          correctOptionIndex: 1,
          marks: 2,
          negativeMarks: 0.5,
        },
        {
          questionText: 'In MongoDB, which method creates a compound index?',
          options: ['createIndex()', 'addIndex()', 'setIndex()', 'makeIndex()'],
          correctOptionIndex: 0,
          marks: 2,
          negativeMarks: 0.5,
        },
        {
          questionText: 'Which protocol is used for real-time bidirectional web communication?',
          options: ['SMTP', 'FTP', 'WebSocket', 'POP3'],
          correctOptionIndex: 2,
          marks: 2,
          negativeMarks: 0.5,
        },
      ],
    });

    console.log('Sample Live Exam created! Seeding complete.');
    process.exit(0);
  } catch (error) {
    console.error('Seeding error:', error);
    process.exit(1);
  }
};

seedDatabase();
