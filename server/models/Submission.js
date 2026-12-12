import mongoose from 'mongoose';

const submissionSchema = new mongoose.Schema(
  {
    examId: { type: mongoose.Schema.Types.ObjectId, ref: 'Exam', required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    answers: {
      type: Map,
      of: mongoose.Schema.Types.Mixed, // MCQ ke liye Number (0-3), TEXT ke liye String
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
    latestSnapshot: { type: String, default: null }, // Base64 compressed webcam image
    lastSnapshotAt: { type: Date },
  },
  { timestamps: true }
);

// 200 concurrent students ke fast queries ke liye compound index
submissionSchema.index({ examId: 1, studentId: 1 }, { unique: true });

export default mongoose.model('Submission', submissionSchema);
