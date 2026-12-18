import nodemailer from 'nodemailer';

const PORTAL_URL = (
  process.env.CLIENT_URL || 'https://online-exam-portal-dc1f.vercel.app'
).replace(/\/+$/, '');

const formatIST = (date) =>
  new Date(date).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }) + ' IST';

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
            <div style="font-family: Arial, sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
              <h2 style="color: #4f46e5; margin-bottom: 6px; margin-top: 0;">ProctorGuard Exam Portal Access</h2>
              <p>Hello <strong>${s.name || 'Candidate'}</strong> (Roll No: <strong>${s.rollNo || 'N/A'}</strong>),</p>
              <p>Your candidate account has been registered by the Exam Admin. Sign in using the credentials below:</p>
              <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 14px;">
                <p style="margin: 6px 0;"><strong>Portal URL:</strong> <a href="${PORTAL_URL}" style="color: #4f46e5;">${PORTAL_URL}</a></p>
                <p style="margin: 6px 0;"><strong>User ID (Email):</strong> ${s.email}</p>
                <p style="margin: 6px 0;"><strong>Password:</strong> ${s.plainPassword}</p>
              </div>
              ${
                exam
                  ? `<div style="background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 13px;">
                       <p style="margin: 4px 0;"><strong>Scheduled Exam:</strong> ${exam.title}</p>
                       <p style="margin: 4px 0;"><strong>Start Time (IST):</strong> ${formatIST(exam.scheduledStartTime)}</p>
                       <p style="margin: 4px 0;"><strong>End Time (IST):</strong> ${formatIST(exam.scheduledEndTime)}</p>
                       <p style="margin: 4px 0;"><strong>Duration:</strong> ${exam.durationMinutes} Mins | <strong>Total Questions:</strong> ${exam.questions?.length || 0}</p>
                     </div>`
                  : ''
              }
              <p style="margin: 18px 0;">
                <a href="${PORTAL_URL}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 6px; font-weight: bold;">
                  Open Exam Portal
                </a>
              </p>
              <p style="font-size: 12px; color: #64748b; margin-bottom: 0;">Keep these credentials private. Single-device session lock is active during the exam.</p>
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

// 2. Send Personalized Exam Schedule, Portal Link & Login Details ONLY to Selected/Assigned Students
export const sendExamScheduleEmail = async (students, exam) => {
  const validRecipients = students.filter((s) => isDeliverableEmail(s.email));
  if (validRecipients.length === 0) {
    return { sent: 0, failed: 0, errors: [] };
  }

  const transporter = createTransporter();
  await transporter.verify();

  const startStr = formatIST(exam.scheduledStartTime);
  const endStr = formatIST(exam.scheduledEndTime);
  const totalQuestions = exam.questions?.length || 0;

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
          subject: `Exam Scheduled: ${exam.title} | Login Details & Schedule`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
              <h2 style="color: #4f46e5; margin-bottom: 8px; margin-top: 0;">Exam Schedule & Login Instructions</h2>
              <p>Hello <strong>${s.name || 'Candidate'}</strong>${s.rollNo ? ` (Roll No: <strong>${s.rollNo}</strong>)` : ''},</p>
              <p>Your online proctored exam has been scheduled. Please check your schedule and login details below:</p>

              <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
                <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Exam Name</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.title}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Start Time (IST)</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${startStr}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>End Time (IST)</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${endStr}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Duration</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${exam.durationMinutes} Minutes</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #cbd5e1;"><strong>Total Questions</strong></td><td style="padding: 8px; border: 1px solid #cbd5e1;">${totalQuestions} Questions</td></tr>
              </table>

              <div style="background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px; padding: 14px; margin: 16px 0; font-size: 14px;">
                <p style="margin: 6px 0;"><strong>Portal Link:</strong> <a href="${PORTAL_URL}" style="color: #4f46e5;">${PORTAL_URL}</a></p>
                <p style="margin: 6px 0;"><strong>Registered Email:</strong> ${s.email}</p>
                <p style="margin: 6px 0;"><strong>Password (Default / Roll No):</strong> ${s.rollNo || 'Use the password sent during registration'}</p>
              </div>

              <p style="margin: 18px 0;">
                <a href="${PORTAL_URL}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 6px; font-weight: bold;">
                  Open Exam Portal
                </a>
              </p>

              <h4 style="margin-bottom: 6px;">How to Login & Attempt:</h4>
              <ol style="font-size: 14px; color: #334155; padding-left: 18px; line-height: 1.6; margin-top: 0;">
                <li>Open the Exam Portal using the link above.</li>
                <li>Sign in with your <strong>Registered Email</strong> and <strong>Password (Roll No if not changed)</strong>.</li>
                <li>Allow Camera, Microphone &amp; Fullscreen permissions when the exam unlocks.</li>
              </ol>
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
        console.error(`Failed sending schedule email to ${batch[idx].email}:`, res.reason?.message);
      }
    });
  }

  return { sent, failed, errors };
};
