import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema({
  questionType: {
    type: String,
    enum: ['MCQ', 'TEXT'],
    default: 'MCQ',
  },
  questionText: { type: String, required: true },
  options: [{ type: String }], // Sirf MCQ ke liye
  correctOptionIndex: { type: Number, default: 0 }, // MCQ ke liye
  expectedTextAnswer: { type: String, default: '' }, // TEXT question ke auto-evaluation ke liye (optional)
  marks: { type: Number, default: 1 },
  negativeMarks: { type: Number, default: 0 },
  timeLimitSeconds: { type: Number, default: 0 }, // Optional per-question timer (0 = disabled)
});

const examSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    description: { type: String },
    durationMinutes: { type: Number, required: true },
    maxWarnings: { type: Number, default: 3 },
    scheduledStartTime: { type: Date, required: true },
    scheduledEndTime: { type: Date, required: true },
    isPublished: { type: Boolean, default: true },
    requireWebcam: { type: Boolean, default: true },
    enableQuestionTimer: { type: Boolean, default: false }, // Admin toggle for per-question auto-next/submit
    assignedStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], // Selected candidates (max 200)
    questions: [questionSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export default mongoose.model('Exam', examSchema);
