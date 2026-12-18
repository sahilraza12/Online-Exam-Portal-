const API_URL = 'http://127.0.0.1:5000/api';

async function simulateStudent(index) {
  const email = `student${index}@college.edu`;
  const password = 'password123';

  // 1. Login
  const loginRes = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (!loginRes.ok) {
    const errBody = await loginRes.text();
    throw new Error(`Login failed (${loginRes.status}) for ${email}: ${errBody}`);
  }

  const { token } = await loginRes.json();
  if (!token) throw new Error(`Token missing for ${email}`);

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // 2. Fetch Active Exams
  const examsRes = await fetch(`${API_URL}/exams/active`, { headers });
  if (!examsRes.ok) {
    throw new Error(`Fetch active exams failed (${examsRes.status})`);
  }

  const exams = await examsRes.json();
  if (!Array.isArray(exams) || exams.length === 0) {
    throw new Error('No active exams found. Run "node seed.js" first.');
  }
  const examId = exams[0]._id;

  // 3. Start Exam
  const startRes = await fetch(`${API_URL}/exams/${examId}/start`, {
    method: 'POST',
    headers,
  });

  if (!startRes.ok) {
    const errBody = await startRes.text();
    throw new Error(`Start exam failed (${startRes.status}): ${errBody}`);
  }

  const { questions } = await startRes.json();

  // 4. Save Answers
  const answers = {};
  questions.forEach((q, idx) => {
    answers[q._id] = idx % 4;
  });

  const saveRes = await fetch(`${API_URL}/exams/${examId}/save-progress`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ answers }),
  });

  if (!saveRes.ok) {
    throw new Error(`Save progress failed (${saveRes.status})`);
  }

  return true;
}

async function runLoadTest() {
  console.log('Starting 200 concurrent students simulation...');
  const start = Date.now();

  let totalSuccess = 0;
  let totalFailed = 0;
  let sampleError = null;

  // Run four batches of 50 students to prevent the OS socket queue from overflowing
  const batchSize = 50;
  for (let batchStart = 1; batchStart <= 200; batchStart += batchSize) {
    const tasks = [];
    for (let i = batchStart; i < batchStart + batchSize; i++) {
      tasks.push(simulateStudent(i));
    }

    const results = await Promise.allSettled(tasks);
    results.forEach((r) => {
      if (r.status === 'fulfilled') {
        totalSuccess++;
      } else {
        totalFailed++;
        if (!sampleError) sampleError = r.reason?.message || r.reason;
      }
    });
  }

  console.log(`Completed in ${((Date.now() - start) / 1000).toFixed(2)}s`);
  console.log(`Success: ${totalSuccess}/200 | Failed: ${totalFailed}/200`);

  if (sampleError) {
    console.error('\nSample Failure Reason:', sampleError);
  }
}

runLoadTest();
