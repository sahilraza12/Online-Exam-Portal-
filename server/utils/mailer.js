import nodemailer from 'nodemailer';

const createTransporter = () => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    throw new Error('EMAIL_USER or EMAIL_PASS is missing in server environment variables.');
  }

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true, // SSL/TLS on port 465 (most reliable on Render/cloud servers)
    pool: true,
    maxConnections: 3,
    maxMessages: 50,
    auth: {
      user: process.env.EMAIL_USER.trim(),
      pass: process.env.EMAIL_PASS.replace(/\s+/g, ''), // Strips accidental spaces from 16-char App Password
    },
  });
};

// Skip seeded dummy @college.edu addresses so Gmail SMTP doesn't get rate-limited by bounces
const isDeliverableEmail = (email) => {
  if (!email || !email.includes('@')) return false;
  const lower = email.toLowerCase().trim();
  return !lower.endsWith('@college.edu');
};

// 1. Send Individual Login Credentials (Email + Password/Roll No) when Admin registers candidate(s)
export const sendStudentCredentialsEmails = async (studentsWithPlainPass, exam = null) => {
  const validRecipients = studentsWithPlainPass.filter((s) => isDeliverableEmail(s.email));
  if (validRecipients.length === 0) {
    return { sent: 0, failed: 0, errors: [] };
  }

  const transporter = createTransporter();
  await transporter.verify();

  const loginUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const batchSize = 10;
  let sent = 0;
  let failed = 0;
  const errors = [];

  for (let i = 0; i < validRecipients.length; i += batchSize) {
    const batch = validRecipients.slice(i, i + batchSize);
    const results = await Promise.allSettled(
      batch.map((s) =>
        transporter.sendMail({
          from: `"ProctorGuard Exam Controller" <${process.env.EMAIL_USER.trim()}>`,
          to: s.email.trim(),
          subject: exam
            ? `Exam Credentials & Schedule: ${exam.title}`
            : 'Your ProctorGuard Exam Portal Login Credentials',
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 540px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
              <h2 style="color: #4f46e5; margin-bottom: 6px;">ProctorGuard Exam Portal Access</h2>
              <p>Hello <strong>${s.name}</strong> (Roll No: <strong>${s.rollNo}</strong>),</p>
              <p>Your candidate account has been registered by the Exam Admin. Sign in using the credentials below:</p>
              <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 14px;">
                <p style="margin: 4px 0;"><strong>Portal URL:</strong> <a href="${loginUrl}">${loginUrl}</a></p>
                <p style="margin: 4px 0;"><strong>User ID (Email):</strong> ${s.email}</p>
                <p style="margin: 4px 0;"><strong>Password:</strong> ${s.plainPassword}</p>
              </div>
              ${
                exam
                  ? `<div style="background: #eef2ff; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px;">
                       <p style="margin: 4px 0;"><strong>Scheduled Exam:</strong> ${exam.title}</p>
                       <p style="margin: 4px 0;"><strong>Start Time (IST):</strong> ${new Date(exam.scheduledStartTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
                       <p style="margin: 4px 0;"><strong>End Time (IST):</strong> ${new Date(exam.scheduledEndTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>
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

    results.forEach((res, idx) => {
      if (res.status === 'fulfilled') {
        sent += 1;
      } else {
        failed += 1;
        errors.push(`${batch[idx].email}: ${res.reason?.message || 'Send failed'}`);
        console.error(`Failed sending credential email to ${batch[idx].email}:`, res.reason?.message);
      }
    });
  }

  return { sent, failed, errors };
};

// 2. Send Exam Schedule & Instructions ONLY to Selected/Assigned Students
export const sendExamScheduleEmail = async (students, exam) => {
  const validEmails = students
    .map((s) => s.email)
    .filter((email) => isDeliverableEmail(email));

  if (validEmails.length === 0) {
    return { sent: 0 };
  }

  const transporter = createTransporter();
  await transporter.verify();

  const loginUrl = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const startStr = new Date(exam.scheduledStartTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const endStr = new Date(exam.scheduledEndTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const batchSize = 25;
  for (let i = 0; i < validEmails.length; i += batchSize) {
    const batch = validEmails.slice(i, i + batchSize);
    await transporter.sendMail({
      from: `"ProctorGuard Exam Controller" <${process.env.EMAIL_USER.trim()}>`,
      to: process.env.EMAIL_USER.trim(),
      bcc: batch,
      subject: `Exam Scheduled: ${exam.title}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #4f46e5; margin-bottom: 8px;">Exam Schedule & Login Instructions</h2>
          <p>Dear Candidate, your proctored exam has been scheduled. Details are below:</p>
          <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Exam Name</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.title}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Start Time (IST)</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${startStr}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>End Time (IST)</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${endStr}</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Duration</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.durationMinutes} Minutes</td></tr>
            <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Total Questions</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.questions.length} Questions</td></tr>
          </table>
          <h4 style="margin-bottom: 6px;">How to Login & Attempt:</h4>
          <ol style="font-size: 14px; color: #334155; padding-left: 18px; line-height: 1.6;">
            <li>Open the Exam Portal: <a href="${loginUrl}">${loginUrl}</a></li>
            <li>Sign in using your <strong>Registered Email ID</strong> and the <strong>Password / Roll No</strong> sent to your email.</li>
            <li>Allow Camera, Microphone & Fullscreen permissions when the exam unlocks.</li>
          </ol>
        </div>
      `,
    });
  }

  return { sent: validEmails.length };
};
