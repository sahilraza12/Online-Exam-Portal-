import mongoose from 'mongoose';

const submissionSchema = new mongoose.Schema(
  {
    examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    answers: {
      type: Map,
      of: mongoose.Schema.Types.Mixed, // Number (0-3) for MCQ and String for TEXT
      default: {},
    },
    startedAt: { type: Date, default: Date.now },
    submittedAt: { type: Date },
    status: {
      type: String,
      enum: ['IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'DISQUALIFIED'],
      default: 'IN_PROGRESS',
    },
    warningCount: { type: Number, default: 0 },
    violationLogs: [
      {
        reason: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    score: { type: Number, default: 0 },
    scorePublished: { type: Boolean, default: false },
    latestSnapshot: { type: String, default: null }, // Base64 compressed webcam image
    lastSnapshotAt: { type: Date },
  },
  { timestamps: true }
);

// Compound index for fast queries with 200 concurrent students
submissionSchema.index({ examId: 1, studentId: 1 }, { unique: true });

export default mongoose.model('Submission', submissionSchema);
