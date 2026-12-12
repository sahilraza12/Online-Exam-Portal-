import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// 1. Send Individual Login Credentials (Email + Password/Roll No) when Admin uploads CSV
export const sendStudentCredentialsEmails = async (studentsWithPlainPass, exam = null) => {
  const loginUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const batchSize = 20;

  for (let i = 0; i < studentsWithPlainPass.length; i += batchSize) {
    const batch = studentsWithPlainPass.slice(i, i + batchSize);
    await Promise.allSettled(
      batch.map((s) =>
        transporter.sendMail({
          from: `"ProctorGuard Exam Controller" <${process.env.EMAIL_USER}>`,
          to: s.email,
          subject: exam
            ? `Exam Credentials & Schedule: ${exam.title}`
            : 'Your ProctorGuard Exam Portal Login Credentials',
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 540px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
              <h2 style="color: #4f46e5; margin-bottom: 6px;">ProctorGuard Exam Portal Access</h2>
              <p>Hello <strong>${s.name}</strong> (Roll No: <strong>${s.rollNo}</strong>),</p>
              <p>Your candidate account has been registered by the Exam Admin. Sign in using only the credentials below:</p>
              <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 14px;">
                <p style="margin: 4px 0;"><strong>Portal URL:</strong> <a href="${loginUrl}">${loginUrl}</a></p>
                <p style="margin: 4px 0;"><strong>User ID (Email):</strong> ${s.email}</p>
                <p style="margin: 4px 0;"><strong>Password:</strong> ${s.plainPassword}</p>
              </div>
              ${
                exam
                  ? `<div style="background: #eef2ff; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px;">
                       <p style="margin: 4px 0;"><strong>Scheduled Exam:</strong> ${exam.title}</p>
                       <p style="margin: 4px 0;"><strong>Start Time:</strong> ${new Date(exam.scheduledStartTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
                       <p style="margin: 4px 0;"><strong>End Time:</strong> ${new Date(exam.scheduledEndTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
                       <p style="margin: 4px 0;"><strong>Duration:</strong> ${exam.durationMinutes} Mins | <strong>Total Questions:</strong> ${exam.questions.length}</p>
                     </div>`
                  : ''
              }
              <p style="font-size: 12px; color: #64748b;">Keep these credentials private. Single-device session lock is active during the exam.</p>
            </div>
          `,
        })
      )
    );
  }
};

// 2. Send Exam Schedule & Instructions to All Registered Students (when Exam is Created/Updated)
export const sendExamScheduleEmail = async (students, exam) => {
  const loginUrl = process.env.CLIENT_URL || 'http://localhost:5173';
  const startStr = new Date(exam.scheduledStartTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const endStr = new Date(exam.scheduledEndTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const batchSize = 25;
  for (let i = 0; i < students.length; i += batchSize) {
    const batch = students.slice(i, i + batchSize).map((s) => s.email);
    await transporter.sendMail({
      from: `"ProctorGuard Exam Controller" <${process.env.EMAIL_USER}>`,
      bcc: batch,
      subject: `Exam Scheduled: ${exam.title}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #4f46e5; margin-bottom: 8px;">Exam Schedule & Login Instructions</h2>
          <p>Dear Candidate, your proctored exam has been scheduled. Details are below:</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Exam Name</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.title}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Start Time</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${startStr}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>End Time</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${endStr}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Duration</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.durationMinutes} Minutes</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Total Questions</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.questions.length} Questions</td></tr>
          </table>
          <h4 style="margin-bottom: 6px;">How to Login & Attempt:</h4>
          <ol style="font-size: 14px; color: #334155; padding-left: 18px; line-height: 1.6;">
            <li>Open the Exam Portal: <a href="${loginUrl}">${loginUrl}</a></li>
            <li>Sign in using your <strong>Registered Email ID</strong> and the <strong>Password / Roll No</strong> sent to your email.</li>
            <li>Allow Camera & Fullscreen permissions when the exam unlocks.</li>
          </ol>
        </div>
      `,
    });
  }
};
