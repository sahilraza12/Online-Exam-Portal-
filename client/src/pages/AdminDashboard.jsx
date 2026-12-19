import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import socket from '../utils/socket';
import {
  PlusCircle,
  Users,
  AlertTriangle,
  Download,
  LogOut,
  Trash2,
  Ban,
  Upload,
  Edit3,
  Eye,
  X,
  Activity,
  ClipboardList,
  Mail,
  Search,
  UserPlus,
  CheckSquare,
  Square,
  Clock,
} from 'lucide-react';
import mammoth from 'mammoth/mammoth.browser';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import ThemeToggle from '../components/ThemeToggle';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const splitLocalDateTime = (value) => {
  if (!value) return { date: '', hour: '', minute: '', period: 'AM' };

  const [date = '', time = ''] = value.split('T');
  const [hour24 = '0', minute = '00'] = time.split(':');
  const hourNumber = Number(hour24);

  return {
    date,
    hour: String(hourNumber % 12 || 12),
    minute,
    period: hourNumber >= 12 ? 'PM' : 'AM',
  };
};

const combineLocalDateTime = (date, hour, minute, period) => {
  if (!date || !hour || minute === '') return '';

  const hourNumber = Number(hour);
  const hour24 = period === 'PM' ? (hourNumber % 12) + 12 : hourNumber % 12;
  return `${date}T${String(hour24).padStart(2, '0')}:${minute}`;
};

export default function AdminDashboard() {
  const { user, logout } = useAuth();
  const [exams, setExams] = useState([]);
  const [selectedExam, setSelectedExam] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [registeredStudents, setRegisteredStudents] = useState([]);
  const [liveAlerts, setLiveAlerts] = useState([]);
  const [activeTab, setActiveTab] = useState('monitor'); // 'monitor' | 'create' | 'edit' | 'students'
  const [searchQuery, setSearchQuery] = useState('');
  const [studentListSearch, setStudentListSearch] = useState('');
  const [assignSearch, setAssignSearch] = useState('');
  const [bulkStatus, setBulkStatus] = useState('');
  const [documentImportStatus, setDocumentImportStatus] = useState('');
  const [questionDocumentFile, setQuestionDocumentFile] = useState(null);
  const [answerDocumentFile, setAnswerDocumentFile] = useState(null);
  const [sendingMail, setSendingMail] = useState(false);
  const [savingExam, setSavingExam] = useState(false);

  // Single Student Manual Entry State
  const [singleStudent, setSingleStudent] = useState({
    name: '',
    email: '',
    rollNo: '',
    password: '',
  });
  const [addingSingle, setAddingSingle] = useState(false);
  const [singleStatus, setSingleStatus] = useState({ type: '', text: '' });

  // Manual Review & Snapshot Modal State
  const [reviewSub, setReviewSub] = useState(null);
  const [manualScore, setManualScore] = useState(0);

  // Exam Form State
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [maxWarnings, setMaxWarnings] = useState(3);
  const [scheduledStartTime, setScheduledStartTime] = useState('');
  const [scheduledEndTime, setScheduledEndTime] = useState('');
  const [requireWebcam, setRequireWebcam] = useState(true);
  const [enableQuestionTimer, setEnableQuestionTimer] = useState(false);
  const [assignedStudents, setAssignedStudents] = useState([]);
  const [questions, setQuestions] = useState([
    {
      questionType: 'MCQ',
      questionText: '',
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      expectedTextAnswer: '',
      marks: 1,
      negativeMarks: 0,
      timeLimitSeconds: 30,
    },
  ]);

  const fetchExams = useCallback(async () => {
    try {
      const { data } = await api.get('/exams/admin/all');
      setExams(data);
      setSelectedExam((prev) => {
        if (!prev) return data[0] || null;
        return data.find((ex) => ex._id === prev._id) || data[0] || null;
      });
    } catch (err) {
      console.error(err);
    }
  }, []);

  const fetchRegisteredStudents = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/students');
      setRegisteredStudents(data);
    } catch (err) {
      console.error('Error fetching students:', err);
    }
  }, []);

  const fetchSubmissions = useCallback(async (examId) => {
    if (!examId) return;
    try {
      const { data } = await api.get(`/exams/${examId}/submissions`);
      setSubmissions(data);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    fetchExams();
    fetchRegisteredStudents();
  }, [fetchExams, fetchRegisteredStudents]);

  useEffect(() => {
    if (!selectedExam) {
      setSubmissions([]);
      return;
    }

    fetchSubmissions(selectedExam._id);
    socket.connect();
    socket.emit('join_exam', { studentId: user.id, name: 'ADMIN', examId: selectedExam._id });

    const handleStudentUpdate = () => fetchSubmissions(selectedExam._id);
    const handleCheatingAlert = (alertData) => {
      setLiveAlerts((prev) => [alertData, ...prev].slice(0, 20));
      fetchSubmissions(selectedExam._id);
    };

    socket.on('student_status_update', handleStudentUpdate);
    socket.on('admin_cheating_alert', handleCheatingAlert);

    const interval = setInterval(() => fetchSubmissions(selectedExam._id), 15000);
    return () => {
      socket.off('student_status_update', handleStudentUpdate);
      socket.off('admin_cheating_alert', handleCheatingAlert);
      clearInterval(interval);
    };
  }, [selectedExam, user.id, fetchSubmissions]);

  const openEditTab = () => {
    if (!selectedExam) return;
    const toISTLocalValue = (dateStr) => {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(new Date(dateStr));
      const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
      return `${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}`;
    };

    setTitle(selectedExam.title);
    setDescription(selectedExam.description || '');
    setDurationMinutes(selectedExam.durationMinutes);
    setMaxWarnings(selectedExam.maxWarnings);
    setScheduledStartTime(toISTLocalValue(selectedExam.scheduledStartTime));
    setScheduledEndTime(toISTLocalValue(selectedExam.scheduledEndTime));
    setRequireWebcam(selectedExam.requireWebcam);
    setEnableQuestionTimer(Boolean(selectedExam.enableQuestionTimer));
    setAssignedStudents(
      Array.isArray(selectedExam.assignedStudents)
        ? selectedExam.assignedStudents.map((id) => (typeof id === 'object' ? id._id : id))
        : []
    );
    setAssignSearch('');
    setDocumentImportStatus('');
    setQuestionDocumentFile(null);
    setAnswerDocumentFile(null);
    setQuestions(
      selectedExam.questions.length > 0
        ? selectedExam.questions.map((q) => ({
            questionType: q.questionType || 'MCQ',
            questionText: q.questionText,
            options: q.options?.length ? q.options : ['', '', '', ''],
            correctOptionIndex: q.correctOptionIndex ?? 0,
            expectedTextAnswer: q.expectedTextAnswer || '',
            marks: q.marks ?? 1,
            negativeMarks: q.negativeMarks ?? 0,
            timeLimitSeconds: q.timeLimitSeconds ?? 30,
          }))
        : [
            {
              questionType: 'MCQ',
              questionText: '',
              options: ['', '', '', ''],
              correctOptionIndex: 0,
              expectedTextAnswer: '',
              marks: 1,
              negativeMarks: 0,
              timeLimitSeconds: 30,
            },
          ]
    );
    setActiveTab('edit');
  };

  const openCreateTab = () => {
    setTitle('');
    setDescription('');
    setDurationMinutes(30);
    setMaxWarnings(3);
    setScheduledStartTime('');
    setScheduledEndTime('');
    setRequireWebcam(true);
    setEnableQuestionTimer(false);
    setAssignedStudents([]);
    setAssignSearch('');
    setDocumentImportStatus('');
    setQuestionDocumentFile(null);
    setAnswerDocumentFile(null);
    setQuestions([
      {
        questionType: 'MCQ',
        questionText: '',
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        expectedTextAnswer: '',
        marks: 1,
        negativeMarks: 0,
        timeLimitSeconds: 30,
      },
    ]);
    setActiveTab('create');
  };

  // Toggle individual student assignment (Max 200 cap)
  const toggleAssignStudent = (studentId) => {
    setAssignedStudents((prev) => {
      if (prev.includes(studentId)) {
        return prev.filter((id) => id !== studentId);
      }
      if (prev.length >= 200) {
        alert('Maximum 200 students can be assigned to a single exam.');
        return prev;
      }
      return [...prev, studentId];
    });
  };

  const handleSelectAllStudents = () => {
    const filteredIds = filteredAssignableStudents.map((s) => s._id);
    const merged = Array.from(new Set([...assignedStudents, ...filteredIds])).slice(0, 200);
    if (assignedStudents.length + filteredIds.length > 200) {
      alert('Capped at 200 students maximum per exam.');
    }
    setAssignedStudents(merged);
  };

  const handleClearAllStudents = () => {
    setAssignedStudents([]);
  };

  // Single Student Manual Registration Handler
  const handleSingleStudentRegister = async (e) => {
    e.preventDefault();
    setSingleStatus({ type: '', text: '' });
    try {
      setAddingSingle(true);
      const { data } = await api.post('/auth/register', {
        name: singleStudent.name.trim(),
        email: singleStudent.email.trim(),
        rollNo: singleStudent.rollNo.trim(),
        password: singleStudent.password.trim() || singleStudent.rollNo.trim(),
        role: 'student',
      });
      setSingleStatus({
        type: 'success',
        text: data.message || 'Student added & login credentials sent via email!',
      });
      setSingleStudent({ name: '', email: '', rollNo: '', password: '' });
      fetchRegisteredStudents();
    } catch (err) {
      setSingleStatus({
        type: 'error',
        text: err.response?.data?.message || 'Failed to register student',
      });
    } finally {
      setAddingSingle(false);
    }
  };

  // Delete Registered Student Handler
  const handleDeleteStudent = async (student) => {
    if (!window.confirm(`Delete student "${student.name}" (${student.rollNo}) permanently?`)) return;
    try {
      const { data } = await api.delete(`/auth/students/${student._id}`);
      alert(data.message);
      setRegisteredStudents((prev) => prev.filter((s) => s._id !== student._id));
      setAssignedStudents((prev) => prev.filter((id) => id !== student._id));
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete student');
    }
  };

  // Delete Exam Handler
  const handleDeleteExam = async () => {
    if (!selectedExam) return;
    if (
      !window.confirm(
        `Are you sure you want to delete exam "${selectedExam.title}" and all its submissions?`
      )
    ) {
      return;
    }
    try {
      const { data } = await api.delete(`/exams/${selectedExam._id}`);
      alert(data.message);
      setSelectedExam(null);
      fetchExams();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete exam');
    }
  };

  // Upgraded CSV Upload (Supports both MCQ & TEXT questions)
  const handleCSVUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.csv')) {
      alert('Please upload a CSV file. In Excel, use Save As and select CSV (Comma delimited).');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length === 0) {
        alert('CSV file khali hai!');
        return;
      }

      const firstLower = lines[0].toLowerCase();
      const dataLines =
        firstLower.startsWith('question') || firstLower.startsWith('type') ? lines.slice(1) : lines;

      const parsed = dataLines
        .map((line) => {
          const cols = line
            .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
            .map((c) => c.trim().replace(/^"|"$/g, ''));

          if (!cols[0]) return null;

          const isExplicitType = ['MCQ', 'TEXT'].includes(cols[0].toUpperCase());
          const qType = isExplicitType ? cols[0].toUpperCase() : 'MCQ';
          const offset = isExplicitType ? 1 : 0;

          const qText = cols[offset];
          if (!qText) return null;

          if (qType === 'TEXT') {
            return {
              questionType: 'TEXT',
              questionText: qText,
              options: [],
              correctOptionIndex: 0,
              expectedTextAnswer: cols[offset + 5] || cols[offset + 1] || '',
              marks: Number(cols[offset + 6]) || Number(cols[offset + 2]) || 2,
              negativeMarks: 0,
              timeLimitSeconds: Number(cols[offset + 8]) || 30,
            };
          }

          const rawAns = (cols[offset + 5] || '0').toUpperCase();
          const letterMap = { A: 0, B: 1, C: 2, D: 3 };
          const correctIndex =
            letterMap[rawAns] !== undefined
              ? letterMap[rawAns]
              : Math.min(3, Math.max(0, Number(rawAns) || 0));

          return {
            questionType: 'MCQ',
            questionText: qText,
            options: [
              cols[offset + 1] || 'Option A',
              cols[offset + 2] || 'Option B',
              cols[offset + 3] || 'Option C',
              cols[offset + 4] || 'Option D',
            ],
            correctOptionIndex: correctIndex,
            expectedTextAnswer: '',
            marks: Number(cols[offset + 6]) || 1,
            negativeMarks: Number(cols[offset + 7]) || 0,
            timeLimitSeconds: Number(cols[offset + 8]) || 30,
          };
        })
        .filter(Boolean);

      if (parsed.length > 0) {
        setQuestions((prev) =>
          prev.length === 1 && prev[0].questionText === '' ? parsed : [...prev, ...parsed]
        );
        alert(`${parsed.length} questions imported. Use the Save/Publish button below.`);
      } else {
        alert('The CSV could not be parsed. Download the sample CSV and verify the format.');
      }

      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const downloadSampleCSV = () => {
    const sample =
      'Type,Question,OptionA,OptionB,OptionC,OptionD,Answer,Marks,NegativeMarks,TimeSeconds\n' +
      'MCQ,"What is the time complexity of Binary Search?","O(n)","O(log n)","O(n^2)","O(1)",1,2,0.5,30\n' +
      'TEXT,"Which data structure uses LIFO principle?","","","","","Stack",2,0,45';
    const link = document.createElement('a');
    link.href = 'data:text/csv;charset=utf-8,' + encodeURI(sample);
    link.download = 'sample_mixed_questions.csv';
    link.click();
  };

  const extractPdfText = async (file) => {
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const lineMap = new Map();
      content.items.forEach((item) => {
        if (!item.str?.trim()) return;
        const y = Math.round((item.transform?.[5] || 0) / 2) * 2;
        if (!lineMap.has(y)) lineMap.set(y, []);
        lineMap.get(y).push({
          x: item.transform?.[4] || 0,
          text: item.str.trim(),
        });
      });
      const lines = Array.from(lineMap.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([, items]) =>
          items.sort((a, b) => a.x - b.x).map((item) => item.text).join(' ').trim()
        )
        .filter(Boolean);
      pages.push(lines.join('\n'));
    }
    return pages.join('\n');
  };

  const extractDocumentText = async (file) => {
    const extension = file.name.toLowerCase();
    if (extension.endsWith('.pdf')) return extractPdfText(file);
    if (extension.endsWith('.docx')) {
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return result.value;
    }
    throw new Error('The question file must be PDF or Word (.docx).');
  };

  const parseAnswerDocument = (text) => {
    const answers = new Map();
    const normalized = String(text || '')
      .replace(/\r/g, '\n')
      .replace(/\bPage\s+\d+\b/gi, '\n')
      // Glued PDF table rows ko alag lines mein todo: "Answer1 A ...2 D ..."
      .replace(
        /([a-zA-Z.)\]])(\d{1,3})\s*([.):\-]\s*)?([A-D])\*?(?=\s|$|[.,;):\-])/g,
        (_, prev, num, sep, opt) => `${prev}\n${num}${sep || ' '}${opt}`
      )
      // Same-line pairs split karo: "1. A 2. B 3. C"
      .replace(
        /(\s)(\d{1,3})\s*([.):\-])\s*([A-D])\*?(?=\s|$|[.,;):\-])/g,
        (_, _space, num, sep, opt) => `\n${num}${sep} ${opt}`
      );

    const lines = normalized
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    lines.forEach((line) => {
      // Format: "1 A Hotel Housekeeping" ya "2 D* All of the above"
      let match = line.match(
        /^(?:Q(?:uestion)?(?:\s*No\.?|[:.)\-])*\s*)?(\d{1,3})\s+\(?([A-D])\)?\*?(?=\s|$|[.,;):\-])(?:\s+[-–:]?\s*(.*))?$/i
      );

      // Format: "1. A" / "Q1: B" / "1) C - Text"
      if (!match) {
        match = line.match(
          /^(?:Q(?:uestion)?(?:\s*No\.?|[:.)\-])*\s*)?(\d{1,3})\s*[.):\-]\s*\(?([A-D])\)?\*?(?=\s|$|[.,;):\-])(?:\s*[-–:]?\s*(.*))?$/i
        );
      }

      if (match) {
        const qNum = Number(match[1]);
        if (qNum >= 1 && qNum <= 500 && !answers.has(qNum)) {
          answers.set(qNum, {
            letter: match[2].toUpperCase(),
            text: (match[3] || '').trim(),
          });
        }
        return;
      }

      // Direct text answer format: "1. Stack"
      const textMatch = line.match(
        /^(?:Q(?:uestion)?(?:\s*No\.?|[:.)\-])*\s*)?(\d{1,3})[\s.)\-:=]+(.+)$/i
      );
      if (textMatch) {
        const qNum = Number(textMatch[1]);
        if (qNum >= 1 && qNum <= 500 && !answers.has(qNum)) {
          answers.set(qNum, {
            letter: '',
            text: textMatch[2].trim(),
          });
        }
      }
    });

    // Fallback for compact inline keys: "A B C D"
    if (answers.size === 0) {
      normalized
        .replace(/[,\n]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter((value) => /^[A-D]\*?$/i.test(value))
        .forEach((value, index) =>
          answers.set(index + 1, {
            letter: value.replace('*', '').toUpperCase(),
            text: '',
          })
        );
    }

    return answers;
  };

  const parseQuestionDocument = (text) => {
    const cleanText = text.replace(/\r/g, '').trim();
    const markerRegex =
      /\bQ\s*[:.\-]*\s*(\d{1,3})(?:[.)\-:_]|\s)+|(?:^|\n|\s)(\d{1,3})[.)\-]\s+|(\d{1,3})[.)\-]\s+/gi;
    const markers = [];
    let markerMatch;

    while ((markerMatch = markerRegex.exec(cleanText)) !== null) {
      const questionNumber = Number(markerMatch[1] || markerMatch[2] || markerMatch[3]);
      if (questionNumber < 1 || questionNumber > 500) continue;
      if (markers.some((marker) => marker.number === questionNumber)) continue;
      markers.push({
        number: questionNumber,
        start: markerMatch.index + markerMatch[0].length,
        position: markerMatch.index,
      });
    }

    const blocks = markers.map((marker, index) => {
      const nextStart =
        index + 1 < markers.length ? markers[index + 1].position : cleanText.length;
      const blockText = cleanText.slice(marker.start, nextStart).trim();

      const optionRegex = /(?:^|\s)([A-D])[.)\-]\s+/gi;
      const optionMarkers = [];
      let optionMatch;
      while ((optionMatch = optionRegex.exec(blockText)) !== null) {
        optionMarkers.push({
          letter: optionMatch[1].toUpperCase(),
          position: optionMatch.index,
          start: optionMatch.index + optionMatch[0].length,
        });
      }

      if (optionMarkers.length === 0) {
        return {
          number: marker.number,
          text: blockText,
          options: [],
        };
      }

      const questionText = blockText.slice(0, optionMarkers[0].position).trim();

      const options = optionMarkers.map((option, optionIndex) => {
        const rawEnd =
          optionIndex + 1 < optionMarkers.length
            ? optionMarkers[optionIndex + 1].position
            : blockText.length;
        return blockText.slice(option.start, rawEnd).replace(/\s+/g, ' ').trim();
      });

      return {
        number: marker.number,
        text: questionText,
        options,
      };
    });

    return blocks
      .filter((block) => block.text)
      .map((block) => {
        const options = block.options;
        if (options.length >= 2) {
          return {
            questionNumber: block.number,
            questionType: 'MCQ',
            questionText: block.text,
            options: [0, 1, 2, 3].map((i) => options[i] || ''),
            correctOptionIndex: 0,
            expectedTextAnswer: '',
            marks: 1,
            negativeMarks: 0,
            timeLimitSeconds: 30,
          };
        }
        return {
          questionNumber: block.number,
          questionType: 'TEXT',
          questionText: block.text,
          options: [],
          correctOptionIndex: 0,
          expectedTextAnswer: '',
          marks: 2,
          negativeMarks: 0,
          timeLimitSeconds: 30,
        };
      });
  };

  const handleDocumentImport = async (questionFile, answerFile) => {
    if (!questionFile) {
      alert('Select a PDF or Word file for the questions.');
      return;
    }

    try {
      setDocumentImportStatus('Reading the question and answer documents...');
      const questionText = await extractDocumentText(questionFile);
      if (!questionText.trim()) {
        throw new Error('No readable text was found in the question document.');
      }

      let answerMap = new Map();
      if (answerFile) {
        if (!answerFile.name.toLowerCase().endsWith('.pdf')) {
          throw new Error('The answer file must be a PDF.');
        }
        answerMap = parseAnswerDocument(await extractPdfText(answerFile));
      }

      const cleanStr = (str) =>
        String(str || '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '');

      let matchedCount = 0;

      const parsed = parseQuestionDocument(questionText).map((question, index) => {
        const qNum = question.questionNumber || index + 1;
        const answerObj = answerMap.get(qNum);
        if (!answerObj) return question;

        if (question.questionType === 'MCQ') {
          const letterToIndex = { A: 0, B: 1, C: 2, D: 3 };
          let correctOptionIndex =
            answerObj.letter && letterToIndex[answerObj.letter] !== undefined
              ? letterToIndex[answerObj.letter]
              : -1;

          const cleanTarget = cleanStr(answerObj.text);
          if (
            cleanTarget &&
            (correctOptionIndex < 0 ||
              cleanStr(question.options[correctOptionIndex]) !== cleanTarget)
          ) {
            let textMatchIdx = question.options.findIndex(
              (option) => cleanStr(option) === cleanTarget
            );
            if (textMatchIdx === -1) {
              textMatchIdx = question.options.findIndex((option) => {
                const cleanOpt = cleanStr(option);
                return (
                  cleanOpt.length >= 3 &&
                  (cleanTarget.includes(cleanOpt) || cleanOpt.includes(cleanTarget))
                );
              });
            }
            if (textMatchIdx !== -1) correctOptionIndex = textMatchIdx;
          }

          if (correctOptionIndex >= 0) {
            matchedCount += 1;
            return {
              ...question,
              correctOptionIndex: Number(correctOptionIndex),
            };
          }
          return question;
        }

        matchedCount += 1;
        return {
          ...question,
          expectedTextAnswer: answerObj.text || answerObj.letter,
        };
      });

      if (parsed.length === 0) {
        throw new Error('No questions were detected. Use the format: 1. Question text');
      }

      setQuestions((prev) =>
        prev.length === 1 && prev[0].questionText === '' ? parsed : [...prev, ...parsed]
      );
      setDocumentImportStatus(
        `${parsed.length} questions imported${
          answerFile ? ` and ${matchedCount} answers matched & ticked automatically.` : '.'
        }`
      );
      alert(`${parsed.length} questions imported. Use the Save/Publish button below.`);
    } catch (error) {
      console.error(error);
      setDocumentImportStatus('');
      alert(error.message || 'PDF/Word import failed.');
    }
  };

  const downloadSampleStudentsCSV = () => {
    const sample =
      'Name,Email,RollNo,Password\n' +
      'Sahil Raja,sahil@college.edu,2339018,2339018\n' +
      'Faizan Ali,faizan@college.edu,2339019,2339019\n' +
      'Aman Sharma,aman@college.edu,2339020,2339020';
    const link = document.createElement('a');
    link.href = 'data:text/csv;charset=utf-8,' + encodeURI(sample);
    link.download = 'sample_students_200.csv';
    link.click();
  };

  const handleStudentCSVUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target.result;
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const dataLines = lines[0].toLowerCase().startsWith('name') ? lines.slice(1) : lines;

      const students = dataLines
        .map((line) => {
          const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
          if (!cols[0] || !cols[1]) return null;
          return {
            name: cols[0],
            email: cols[1],
            rollNo: cols[2] || '',
            password: cols[3] || cols[2] || '',
          };
        })
        .filter(Boolean);

      try {
        setBulkStatus('Uploading students & queuing credential emails...');
        const { data } = await api.post('/auth/bulk-register', { students });
        setBulkStatus(data.message);
        fetchRegisteredStudents();
      } catch (err) {
        setBulkStatus(err.response?.data?.message || 'Bulk upload failed');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (savingExam) return;
    if (assignedStudents.length === 0) {
      alert('Please select at least 1 student from the Assigned Candidates list below.');
      return;
    }

    try {
      setSavingExam(true);
      // datetime-local values are entered in IST. Store the exact wall clock
      // with an explicit IST offset instead of relying on browser timezone.
      const toISTISOString = (localValue) => new Date(`${localValue}:00+05:30`).toISOString();
      const startISO = toISTISOString(scheduledStartTime);
      const endISO = toISTISOString(scheduledEndTime);

      const payload = {
        title,
        description,
        durationMinutes: Number(durationMinutes),
        maxWarnings: Number(maxWarnings),
        scheduledStartTime: startISO,
        scheduledEndTime: endISO,
        requireWebcam,
        enableQuestionTimer,
        assignedStudents,
        questions: questions.map((q) => ({
          ...q,
          timeLimitSeconds: enableQuestionTimer ? Number(q.timeLimitSeconds) || 30 : 0,
        })),
      };

      if (activeTab === 'edit' && selectedExam) {
        const { data } = await api.put(`/exams/${selectedExam._id}/update`, payload);
        alert(data.message || 'Exam questions & schedule updated!');
        setSelectedExam(data.exam);
      } else {
        const { data } = await api.post('/exams/create', payload);
        alert(data.message || 'Exam scheduled successfully!');
        setSelectedExam(data.exam);
      }

      setActiveTab('monitor');
      fetchExams();
    } catch (err) {
      const message = err.response?.data?.message;
      const details = err.response?.data?.error;
      alert(
        message
          ? [message, details].filter(Boolean).join(': ')
          : err.message || 'Could not reach the server. Please try again.'
      );
    } finally {
      setSavingExam(false);
    }
  };

  const handleSendScheduleEmails = async () => {
    if (!selectedExam) return;
    const targetCount = selectedExam.assignedStudents?.length || registeredStudents.length;
    if (
      !window.confirm(
        `Send exam schedule & login instructions email to ${targetCount} assigned student(s) for "${selectedExam.title}"?`
      )
    ) {
      return;
    }
    try {
      setSendingMail(true);
      const { data } = await api.post(`/exams/${selectedExam._id}/send-invites`);
      alert(data.message);
    } catch (err) {
      const message = err.response?.data?.message;
      const details = err.response?.data?.error;
      alert(
        message
          ? [message, details].filter(Boolean).join(': ')
          : err.message || 'Could not reach the server. Please try again.'
      );
    } finally {
      setSendingMail(false);
    }
  };

  const handleManualScoreSave = async () => {
    if (!reviewSub) return;
    try {
      await api.patch(`/exams/submissions/${reviewSub._id}/score`, { score: manualScore });
      alert('Marks saved and published to the student!');
      setReviewSub(null);
      fetchSubmissions(selectedExam._id);
    } catch (err) {
      alert('Failed to update score');
    }
  };

  const forceTerminateStudent = (studentId, studentName) => {
    if (!window.confirm(`Force-submit exam for ${studentName}?`)) return;
    socket.emit('force_submit_student', { studentId, examId: selectedExam._id });
  };

  const exportCSV = () => {
    if (submissions.length === 0) {
      alert('No candidate submissions yet. Export CSV works once students start or submit the exam.');
      return;
    }
    const headers = ['Roll No,Name,Email,Status,Warnings,Score,Submitted At'];
    const rows = submissions.map((sub) => {
      const s = sub.studentId || {};
      return `"${s.rollNo || 'N/A'}","${s.name || 'Unknown'}","${s.email || ''}","${sub.status}",${sub.warningCount},${sub.score},"${sub.submittedAt ? new Date(sub.submittedAt).toLocaleString() : 'In Progress'}"`;
    });
    const link = document.createElement('a');
    link.href = 'data:text/csv;charset=utf-8,' + encodeURI([headers, ...rows].join('\n'));
    link.download = `${selectedExam.title.replace(/\s+/g, '_')}_Results.csv`;
    link.click();
  };

  const addQuestion = () => {
    setQuestions([
      ...questions,
      {
        questionType: 'MCQ',
        questionText: '',
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        expectedTextAnswer: '',
        marks: 1,
        negativeMarks: 0,
        timeLimitSeconds: 30,
      },
    ]);
  };

  const updateQuestion = (idx, field, value) => {
    const updated = [...questions];
    updated[idx][field] = value;
    setQuestions(updated);
  };

  const updateOption = (qIdx, optIdx, value) => {
    const updated = [...questions];
    updated[qIdx].options[optIdx] = value;
    setQuestions(updated);
  };

  const filteredSubmissions = submissions.filter((sub) => {
    const name = sub.studentId?.name?.toLowerCase() || '';
    const roll = sub.studentId?.rollNo?.toLowerCase() || '';
    return name.includes(searchQuery.toLowerCase()) || roll.includes(searchQuery.toLowerCase());
  });

  const filteredRegisteredStudents = registeredStudents.filter((s) => {
    const q = studentListSearch.toLowerCase();
    return (
      s.name?.toLowerCase().includes(q) ||
      s.email?.toLowerCase().includes(q) ||
      s.rollNo?.toLowerCase().includes(q)
    );
  });

  const filteredAssignableStudents = registeredStudents.filter((s) => {
    const q = assignSearch.toLowerCase();
    return (
      s.name?.toLowerCase().includes(q) ||
      s.email?.toLowerCase().includes(q) ||
      s.rollNo?.toLowerCase().includes(q)
    );
  });

  const activeCandidates = submissions.filter((sub) => sub.status === 'IN_PROGRESS').length;
  const startDateTimeParts = splitLocalDateTime(scheduledStartTime);
  const endDateTimeParts = splitLocalDateTime(scheduledEndTime);

  return (
    <div className="portal-shell admin-shell">
      <header className="portal-header admin-header border-b border-slate-800 px-4 py-4 sm:px-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="/ieclogonew-1.jpeg"
            alt="IEC University"
            className="h-12 w-auto rounded-xl border border-white/10 bg-white p-1 object-contain"
          />
          <div>
            <h1 className="text-lg font-bold tracking-tight">IEC UNIVERSITY</h1>
            <p className="text-xs text-slate-400">Admin console</p>
          </div>
        </div>

        <div className="admin-header-actions flex flex-wrap items-center gap-3">
          <ThemeToggle />
          <button
            onClick={() => setActiveTab('monitor')}
            className={`admin-nav-button px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
              activeTab === 'monitor' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            Live Monitor
          </button>
          <button
            onClick={openCreateTab}
            className={`admin-nav-button flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
              activeTab === 'create' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <PlusCircle size={16} /> Schedule New Exam
          </button>
          <button
            onClick={() => {
              setBulkStatus('');
              setSingleStatus({ type: '', text: '' });
              fetchRegisteredStudents();
              setActiveTab('students');
            }}
            className={`admin-nav-button flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
              activeTab === 'students' ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Users size={16} /> Students ({registeredStudents.length})
          </button>
          <button
            onClick={logout}
            className="admin-logout flex items-center gap-2 bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg text-sm cursor-pointer"
          >
            <LogOut size={16} /> Logout
          </button>
        </div>
      </header>

      <main className="admin-main max-w-7xl mx-auto p-4 sm:p-6">
        <section className="portal-hero admin-hero mb-6 flex flex-wrap items-end justify-between gap-6 p-6 sm:p-8">
          <div className="relative z-10">
            <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-indigo-200">
              <Activity size={14} /> Operations overview
            </p>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Welcome, {user?.name || 'Administrator'}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
              Manage exam schedules, assign selected candidates, and monitor every assessment in real time.
            </p>
          </div>
          <div className="relative z-10 flex flex-wrap gap-3">
            <div className="portal-stat">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Scheduled exams</p>
              <p className="mt-1 text-2xl font-bold text-white">{exams.length}</p>
            </div>
            <div className="portal-stat">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Registered students</p>
              <p className="mt-1 text-2xl font-bold text-white">{registeredStudents.length}</p>
            </div>
            <div className="portal-stat">
              <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
                <ClipboardList size={13} /> In progress
              </p>
              <p className="mt-1 text-2xl font-bold text-white">{activeCandidates}</p>
            </div>
          </div>
        </section>

        {activeTab === 'students' ? (
          <div className="space-y-6 max-w-6xl mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* CARD 1: Single Student Manual Entry */}
              <form
                onSubmit={handleSingleStudentRegister}
                className="admin-panel bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 grid place-items-center text-indigo-300">
                    <UserPlus size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-bold">Add Single Candidate (Manual)</h2>
                    <p className="text-xs text-slate-400">
                      Registers candidate &amp; emails login credentials immediately
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sahil Raja"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                    value={singleStudent.name}
                    onChange={(e) => setSingleStudent({ ...singleStudent, name: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. sahil@gmail.com"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                    value={singleStudent.email}
                    onChange={(e) => setSingleStudent({ ...singleStudent, email: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Roll No *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 2339018"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                      value={singleStudent.rollNo}
                      onChange={(e) => setSingleStudent({ ...singleStudent, rollNo: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">
                      Custom Password <span className="text-slate-500">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Defaults to Roll No"
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                      value={singleStudent.password}
                      onChange={(e) => setSingleStudent({ ...singleStudent, password: e.target.value })}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={addingSingle}
                  className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  <UserPlus size={16} />
                  {addingSingle ? 'Registering & Sending Mail...' : 'Add Candidate & Send Mail'}
                </button>

                {singleStatus.text && (
                  <div
                    className={`p-3.5 rounded-xl text-xs border ${
                      singleStatus.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                        : 'bg-red-500/10 border-red-500/40 text-red-300'
                    }`}
                  >
                    {singleStatus.text}
                  </div>
                )}
              </form>

              {/* CARD 2: Bulk CSV Upload */}
              <div className="admin-panel bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 grid place-items-center text-emerald-300">
                      <Users size={18} />
                    </div>
                    <div>
                      <h2 className="text-base font-bold">Bulk Register Candidates (Up to 200 Batch)</h2>
                      <p className="text-xs text-slate-400">
                        Upload CSV (`Name,Email,RollNo,Password`) to register &amp; email all at once
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">
                    If the Password column is left blank in your CSV, each candidate&apos;s Roll No is automatically set
                    as their password and emailed to their registered inbox.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={downloadSampleStudentsCSV}
                      className="bg-slate-800 hover:bg-slate-700 px-4 py-2.5 rounded-lg text-xs font-medium cursor-pointer"
                    >
                      Download Sample CSV
                    </button>

                    <label className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 px-5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer">
                      <Upload size={15} /> Upload Students CSV
                      <input type="file" accept=".csv" onChange={handleStudentCSVUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                {bulkStatus && (
                  <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/40 text-emerald-300 rounded-xl text-xs">
                    {bulkStatus}
                  </div>
                )}
              </div>
            </div>

            {/* Registered Students Directory Table */}
            <div className="admin-panel bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Users size={16} className="text-indigo-400" />
                  <span>All Registered Students ({filteredRegisteredStudents.length})</span>
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="absolute left-3 top-2.5 text-slate-500" size={15} />
                  <input
                    type="text"
                    placeholder="Search Name, Email or Roll No..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs"
                    value={studentListSearch}
                    onChange={(e) => setStudentListSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="admin-data-table w-full text-left text-sm">
                  <thead className="bg-slate-950/80 text-xs uppercase text-slate-400 border-b border-slate-800 sticky top-0">
                    <tr>
                      <th className="px-4 py-3">#</th>
                      <th className="px-4 py-3">Roll No</th>
                      <th className="px-4 py-3">Full Name</th>
                      <th className="px-4 py-3">Email ID</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredRegisteredStudents.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-4 py-8 text-center text-slate-500 text-xs">
                          No registered students found.
                        </td>
                      </tr>
                    ) : (
                      filteredRegisteredStudents.map((stu, index) => (
                        <tr key={stu._id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3 text-xs text-slate-500">{index + 1}</td>
                          <td className="px-4 py-3 font-mono text-xs">{stu.rollNo || 'N/A'}</td>
                          <td className="px-4 py-3 font-medium">{stu.name}</td>
                          <td className="px-4 py-3 text-xs text-slate-300">{stu.email}</td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(stu)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 text-xs cursor-pointer"
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : activeTab === 'create' || activeTab === 'edit' ? (
          <form
            onSubmit={handleSaveExam}
            className="admin-panel admin-exam-form bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-lg font-bold">
                {activeTab === 'edit' ? `Update Exam: ${selectedExam?.title}` : 'Schedule New Proctored Exam'}
              </h2>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={downloadSampleCSV}
                  className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
                >
                  Download Sample CSV
                </button>
                <label className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer">
                  <Upload size={14} /> Bulk Upload CSV
                  <input type="file" accept=".csv" onChange={handleCSVUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/[0.07] p-4 space-y-3">
              <div>
                <h3 className="text-sm font-semibold">Questions &amp; Answers PDF / Word Import</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Select a PDF or Word (.docx) file for questions and a separate PDF for answers.
                  Format: 1. Question, A. Option, B. Option...
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer">
                  <Upload size={14} />
                  {questionDocumentFile ? `Questions: ${questionDocumentFile.name}` : '1. Question PDF / Word'}
                  <input
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={(event) => setQuestionDocumentFile(event.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <label className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg text-xs font-medium cursor-pointer">
                  <Upload size={14} />
                  {answerDocumentFile ? `Answer Key: ${answerDocumentFile.name}` : '2. Answer Key PDF'}
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(event) => setAnswerDocumentFile(event.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => handleDocumentImport(questionDocumentFile, answerDocumentFile)}
                  className="bg-indigo-600 hover:bg-indigo-500 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Import Automatically
                </button>
              </div>
              {documentImportStatus && (
                <p className="text-xs text-emerald-300">{documentImportStatus}</p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Exam Title</label>
                <input
                  type="text"
                  required
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Start Date & Time (Local Time)</label>
                <div className="grid grid-cols-[1fr_64px_64px_68px] gap-2">
                  <input
                    type="date"
                    required
                    aria-label="Start date"
                    className="min-w-0 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                    value={startDateTimeParts.date}
                    onChange={(e) => setScheduledStartTime(combineLocalDateTime(
                      e.target.value,
                      startDateTimeParts.hour || '12',
                      startDateTimeParts.minute || '00',
                      startDateTimeParts.period
                    ))}
                  />
                  <select
                    required
                    aria-label="Start hour"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-sm"
                    value={startDateTimeParts.hour}
                    onChange={(e) => setScheduledStartTime(combineLocalDateTime(
                      startDateTimeParts.date,
                      e.target.value,
                      startDateTimeParts.minute,
                      startDateTimeParts.period
                    ))}
                  >
                    <option value="" disabled>HH</option>
                    {Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0')).map((hour) => (
                      <option key={hour} value={String(Number(hour))}>{hour}</option>
                    ))}
                  </select>
                  <select
                    required
                    aria-label="Start minute"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-sm"
                    value={startDateTimeParts.minute}
                    onChange={(e) => setScheduledStartTime(combineLocalDateTime(
                      startDateTimeParts.date,
                      startDateTimeParts.hour || '12',
                      e.target.value,
                      startDateTimeParts.period
                    ))}
                  >
                    <option value="" disabled>MM</option>
                    {Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0')).map((minute) => (
                      <option key={minute} value={minute}>{minute}</option>
                    ))}
                  </select>
                  <select
                    required
                    aria-label="Start AM or PM"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-sm"
                    value={startDateTimeParts.period}
                    onChange={(e) => setScheduledStartTime(combineLocalDateTime(
                      startDateTimeParts.date,
                      startDateTimeParts.hour || '12',
                      startDateTimeParts.minute,
                      e.target.value
                    ))}
                  >
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">End Date & Time (Local Time)</label>
                <div className="grid grid-cols-[1fr_64px_64px_68px] gap-2">
                  <input
                    type="date"
                    required
                    aria-label="End date"
                    className="min-w-0 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                    value={endDateTimeParts.date}
                    onChange={(e) => setScheduledEndTime(combineLocalDateTime(
                      e.target.value,
                      endDateTimeParts.hour || '12',
                      endDateTimeParts.minute || '00',
                      endDateTimeParts.period
                    ))}
                  />
                  <select
                    required
                    aria-label="End hour"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-sm"
                    value={endDateTimeParts.hour}
                    onChange={(e) => setScheduledEndTime(combineLocalDateTime(
                      endDateTimeParts.date,
                      e.target.value,
                      endDateTimeParts.minute,
                      endDateTimeParts.period
                    ))}
                  >
                    <option value="" disabled>HH</option>
                    {Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0')).map((hour) => (
                      <option key={hour} value={String(Number(hour))}>{hour}</option>
                    ))}
                  </select>
                  <select
                    required
                    aria-label="End minute"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-sm"
                    value={endDateTimeParts.minute}
                    onChange={(e) => setScheduledEndTime(combineLocalDateTime(
                      endDateTimeParts.date,
                      endDateTimeParts.hour || '12',
                      e.target.value,
                      endDateTimeParts.period
                    ))}
                  >
                    <option value="" disabled>MM</option>
                    {Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0')).map((minute) => (
                      <option key={minute} value={minute}>{minute}</option>
                    ))}
                  </select>
                  <select
                    required
                    aria-label="End AM or PM"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-2 text-sm"
                    value={endDateTimeParts.period}
                    onChange={(e) => setScheduledEndTime(combineLocalDateTime(
                      endDateTimeParts.date,
                      endDateTimeParts.hour || '12',
                      endDateTimeParts.minute,
                      e.target.value
                    ))}
                  >
                    <option value="AM">AM</option>
                    <option value="PM">PM</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1">Instructions</label>
                <input
                  type="text"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Total Exam Duration (Mins)</label>
                <input
                  type="number"
                  required
                  min="1"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Max Warnings</label>
                <input
                  type="number"
                  required
                  min="1"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                  value={maxWarnings}
                  onChange={(e) => setMaxWarnings(e.target.value)}
                />
              </div>
            </div>

            {/* Proctoring & Optional Per-Question Auto-Next/Submit Toggles */}
            <div className="flex flex-wrap items-center gap-6 text-sm bg-slate-950/60 border border-slate-800 rounded-xl p-4">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireWebcam}
                  onChange={(e) => setRequireWebcam(e.target.checked)}
                />
                <span>Require Mandatory Webcam Proctoring (Live Snapshots)</span>
              </label>

              <label className="flex items-center gap-2 text-indigo-300 font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableQuestionTimer}
                  onChange={(e) => setEnableQuestionTimer(e.target.checked)}
                />
                <Clock size={15} />
                <span>Enable Per-Question Timer (Auto-Next &amp; Auto-Submit on Timeout)</span>
              </label>
            </div>

            {/* Selective Student Assignment Picker (Tick/Cross + Select All up to 200) */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Assign Candidates &amp; Send Email Invites ({assignedStudents.length} / 200 Selected)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Only checked (✓) students will see this exam and receive the schedule email.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2 text-slate-500" size={14} />
                    <input
                      type="text"
                      placeholder="Filter students..."
                      className="bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs"
                      value={assignSearch}
                      onChange={(e) => setAssignSearch(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSelectAllStudents}
                    className="flex items-center gap-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  >
                    <CheckSquare size={14} /> Select All
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAllStudents}
                    className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  >
                    <Square size={14} /> Unselect All
                  </button>
                </div>
              </div>

              <div className="max-h-52 overflow-y-auto border border-slate-800 rounded-lg divide-y divide-slate-800/70">
                {filteredAssignableStudents.length === 0 ? (
                  <p className="p-4 text-center text-xs text-slate-500">
                    No registered students found. Go to the Students tab to register candidates first.
                  </p>
                ) : (
                  filteredAssignableStudents.map((stu) => {
                    const isChecked = assignedStudents.includes(stu._id);
                    return (
                      <div
                        key={stu._id}
                        onClick={() => toggleAssignStudent(stu._id)}
                        className={`flex items-center justify-between px-3.5 py-2 text-xs cursor-pointer transition ${
                          isChecked ? 'bg-indigo-500/10 text-white' : 'hover:bg-slate-900 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            className="accent-indigo-500 cursor-pointer"
                          />
                          <span className="font-mono text-indigo-300">{stu.rollNo || 'N/A'}</span>
                          <span className="font-medium">{stu.name}</span>
                          <span className="text-slate-500">({stu.email})</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            isChecked
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-red-500/15 text-red-400'
                          }`}
                        >
                          {isChecked ? '✓ Selected' : '✕ Excluded'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Questions Section */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm text-slate-300">Questions ({questions.length})</h3>
                <button
                  type="button"
                  onClick={addQuestion}
                  className="text-xs bg-indigo-600/20 text-indigo-400 border border-indigo-500/40 px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  + Add Question
                </button>
              </div>

              {questions.map((q, qIdx) => (
                <div
                  key={qIdx}
                  className="admin-question-card bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-bold text-indigo-400">Question #{qIdx + 1}</span>
                      <select
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-white"
                        value={q.questionType || 'MCQ'}
                        onChange={(e) => updateQuestion(qIdx, 'questionType', e.target.value)}
                      >
                        <option value="MCQ">MCQ (4 Options)</option>
                        <option value="TEXT">Direct Text Answer</option>
                      </select>
                    </div>

                    {questions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setQuestions(questions.filter((_, i) => i !== qIdx))}
                        className="text-red-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    required
                    placeholder="Enter question text..."
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                    value={q.questionText}
                    onChange={(e) => updateQuestion(qIdx, 'questionText', e.target.value)}
                  />

                  {q.questionType === 'TEXT' ? (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">
                        Expected Exact Answer (For auto-grading — leave blank for manual review)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Stack or O(log n)"
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                        value={q.expectedTextAnswer || ''}
                        onChange={(e) => updateQuestion(qIdx, 'expectedTextAnswer', e.target.value)}
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {(q.options?.length ? q.options : ['', '', '', '']).map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${qIdx}`}
                            checked={q.correctOptionIndex === optIdx}
                            onChange={() => updateQuestion(qIdx, 'correctOptionIndex', optIdx)}
                          />
                          <input
                            type="text"
                            required={q.questionType !== 'TEXT'}
                            placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-sm"
                            value={opt}
                            onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-4 text-xs pt-1">
                    <div>
                      <label className="text-slate-400 mr-2">Marks:</label>
                      <input
                        type="number"
                        className="w-16 bg-slate-900 border border-slate-800 rounded px-2 py-1"
                        value={q.marks}
                        onChange={(e) => updateQuestion(qIdx, 'marks', Number(e.target.value))}
                      />
                    </div>
                    {q.questionType !== 'TEXT' && (
                      <div>
                        <label className="text-slate-400 mr-2">Negative:</label>
                        <input
                          type="number"
                          step="0.25"
                          className="w-16 bg-slate-900 border border-slate-800 rounded px-2 py-1"
                          value={q.negativeMarks}
                          onChange={(e) => updateQuestion(qIdx, 'negativeMarks', Number(e.target.value))}
                        />
                      </div>
                    )}
                    {enableQuestionTimer && (
                      <div>
                        <label className="text-indigo-300 font-medium mr-2">Question Time (Secs):</label>
                        <input
                          type="number"
                          min="5"
                          required
                          className="w-20 bg-slate-900 border border-indigo-500/40 rounded px-2 py-1 text-indigo-200"
                          value={q.timeLimitSeconds ?? 30}
                          onChange={(e) => updateQuestion(qIdx, 'timeLimitSeconds', Number(e.target.value))}
                        />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={savingExam}
              className="bg-emerald-600 hover:bg-emerald-500 px-6 py-2.5 rounded-lg font-semibold text-sm cursor-pointer disabled:cursor-wait disabled:opacity-60"
            >
              {savingExam
                ? 'Publishing Exam...'
                : activeTab === 'edit'
                  ? `Save Updated Exam (${assignedStudents.length} Students)`
                  : `Publish & Send Invites to ${assignedStudents.length} Selected Students`}
            </button>
          </form>
        ) : (
          <div className="space-y-6">
            <div className="admin-toolbar bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-sm text-slate-400">Exam:</label>
                <select
                  className="bg-slate-950 border border-slate-800 rounded-lg px-4 py-2 text-sm"
                  value={selectedExam?._id || ''}
                  onChange={(e) => {
                    const found = exams.find((ex) => ex._id === e.target.value);
                    setSelectedExam(found);
                    setLiveAlerts([]);
                  }}
                >
                  {exams.map((ex) => (
                    <option key={ex._id} value={ex._id}>
                      {ex.title} ({new Date(ex.scheduledStartTime).toLocaleDateString()})
                    </option>
                  ))}
                </select>
                {selectedExam && (
                  <span className="text-xs text-slate-400">
                    Assigned: <strong className="text-indigo-300">{selectedExam.assignedStudents?.length || 'All'}</strong>
                  </span>
                )}
              </div>

              {selectedExam && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={handleSendScheduleEmails}
                    disabled={sendingMail}
                    className="flex items-center gap-2 bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer disabled:opacity-50"
                  >
                    <Mail size={16} />
                    {sendingMail ? 'Sending Emails...' : 'Send Invite Emails'}
                  </button>

                  <button
                    onClick={openEditTab}
                    className="flex items-center gap-2 bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-600/30 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer"
                  >
                    <Edit3 size={16} /> Edit Exam / Students
                  </button>

                  <button
                    onClick={exportCSV}
                    className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 px-4 py-2 rounded-lg text-sm cursor-pointer"
                  >
                    <Download size={16} /> Export CSV
                  </button>

                  <button
                    onClick={handleDeleteExam}
                    className="flex items-center gap-2 bg-red-600/20 border border-red-500/40 text-red-300 hover:bg-red-600/30 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer"
                  >
                    <Trash2 size={16} /> Delete Exam
                  </button>
                </div>
              )}
            </div>

            {liveAlerts.length > 0 && (
              <div className="bg-red-950/40 border border-red-500/40 rounded-xl p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-red-400 mb-2 flex items-center gap-2">
                  <AlertTriangle size={14} /> Real-Time Cheating Alerts
                </h3>
                <div className="max-h-28 overflow-y-auto space-y-1 text-xs">
                  {liveAlerts.map((a, idx) => (
                    <div key={idx} className="text-red-200 flex justify-between">
                      <span>
                        <strong>{a.name}</strong>: {a.reason} (Warning #{a.warningCount})
                      </span>
                      <span className="text-red-400">{new Date(a.timestamp).toLocaleTimeString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="admin-candidate-table bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Users size={16} className="text-indigo-400" />
                  <span>Exam Attempts ({filteredSubmissions.length})</span>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-2.5 text-slate-500" size={15} />
                  <input
                    type="text"
                    placeholder="Search Roll No or Name..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="admin-data-table w-full text-left text-sm">
                  <thead className="bg-slate-950/60 text-xs uppercase text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-3">Live Cam</th>
                      <th className="px-4 py-3">Roll No</th>
                      <th className="px-4 py-3">Student Name</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Warnings</th>
                      <th className="px-4 py-3">Score</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredSubmissions.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="px-4 py-8 text-center text-slate-500 text-xs">
                          No candidates have started this exam yet.
                        </td>
                      </tr>
                    ) : (
                      filteredSubmissions.map((sub) => (
                        <tr key={sub._id} className="hover:bg-slate-800/30">
                          <td className="px-4 py-3">
                            {sub.latestSnapshot ? (
                              <img
                                src={sub.latestSnapshot}
                                alt="Cam"
                                className="h-10 w-14 object-cover rounded border border-slate-700"
                              />
                            ) : (
                              <span className="text-xs text-slate-500">No feed</span>
                            )}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">{sub.studentId?.rollNo || 'N/A'}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium">{sub.studentId?.name || 'Unknown'}</div>
                            <div className="text-xs text-slate-400">{sub.studentId?.email}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                                sub.status === 'IN_PROGRESS'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : sub.status === 'DISQUALIFIED'
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {sub.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={sub.warningCount > 0 ? 'text-red-400 font-bold' : 'text-slate-300'}>
                              {sub.warningCount} / {selectedExam?.maxWarnings || 3}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-bold text-indigo-300">{sub.score}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => {
                                  setReviewSub(sub);
                                  setManualScore(sub.score);
                                }}
                                title="Inspect Snapshots, Answers & Edit Score"
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 cursor-pointer"
                              >
                                <Eye size={15} />
                              </button>
                              {sub.status === 'IN_PROGRESS' && (
                                <button
                                  onClick={() =>
                                    forceTerminateStudent(sub.studentId?._id, sub.studentId?.name)
                                  }
                                  title="Force Submit Student Exam"
                                  className="p-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 cursor-pointer"
                                >
                                  <Ban size={15} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Review & Proctoring Inspection Modal */}
        {reviewSub && (
          <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between sticky top-0 bg-slate-900 pb-2 border-b border-slate-800 z-10">
                <div>
                  <h3 className="text-lg font-bold">
                    {reviewSub.studentId?.name} ({reviewSub.studentId?.rollNo})
                  </h3>
                  <p className="text-xs text-slate-400">
                    {reviewSub.studentId?.email} · Status: {reviewSub.status}
                  </p>
                </div>
                <button
                  onClick={() => setReviewSub(null)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              {reviewSub.latestSnapshot && (
                <div>
                  <p className="text-xs text-slate-400 mb-1">Latest Webcam Snapshot:</p>
                  <img
                    src={reviewSub.latestSnapshot}
                    alt="Snapshot"
                    className="w-full max-h-48 object-contain rounded-xl border border-slate-800 bg-black"
                  />
                </div>
              )}

              <div>
                <p className="text-xs text-slate-400 mb-1">
                  Violation Logs ({reviewSub.violationLogs?.length || 0}):
                </p>
                <div className="max-h-24 overflow-y-auto bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs space-y-1">
                  {reviewSub.violationLogs?.length > 0 ? (
                    reviewSub.violationLogs.map((v, idx) => (
                      <div key={idx} className="flex justify-between text-red-300">
                        <span>{v.reason}</span>
                        <span className="text-slate-500">
                          {new Date(v.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-500">Clean session — no violations logged.</p>
                  )}
                </div>
              </div>

              {/* Student Answer Sheet (MCQ + One-Word / One-Sentence Answers) */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Submitted Answers
                  </p>
                  <span className="text-xs text-indigo-300 font-mono">
                    {Object.values(reviewSub.answers || {}).filter(
                      (v) => v !== undefined && v !== null && String(v).trim() !== ''
                    ).length}{' '}
                    / {selectedExam?.questions?.length || 0} Attempted
                  </span>
                </div>

                <div className="max-h-64 overflow-y-auto space-y-2.5 pr-1">
                  {selectedExam?.questions?.map((q, idx) => {
                    const studentAns = reviewSub.answers?.[q._id];
                    const isAttempted =
                      studentAns !== undefined &&
                      studentAns !== null &&
                      String(studentAns).trim() !== '';

                    let displayAns = 'Not Attempted';
                    let isCorrect = null;

                    if (isAttempted) {
                      if (q.questionType === 'TEXT') {
                        displayAns = String(studentAns);
                        if (q.expectedTextAnswer?.trim()) {
                          isCorrect =
                            displayAns.trim().toLowerCase() ===
                            q.expectedTextAnswer.trim().toLowerCase();
                        }
                      } else {
                        const optIdx = Number(studentAns);
                        displayAns = q.options?.[optIdx] ?? `Option ${optIdx + 1}`;
                        isCorrect = optIdx === q.correctOptionIndex;
                      }
                    }

                    return (
                      <div
                        key={q._id || idx}
                        className="rounded-xl border border-slate-800 bg-slate-950/90 p-3 text-xs space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium text-slate-200 leading-relaxed">
                            Q{idx + 1}. {q.questionText}
                          </p>
                          <span className="shrink-0 rounded px-2 py-0.5 text-[10px] font-mono bg-slate-800 text-slate-300">
                            {q.questionType === 'TEXT' ? 'TEXT' : 'MCQ'} · {q.marks}m
                          </span>
                        </div>

                        <div className="pt-1">
                          <span className="text-slate-400 mr-1.5">Student Answer:</span>
                          <span
                            className={`font-semibold break-words ${
                              !isAttempted
                                ? 'text-slate-500 italic'
                                : isCorrect === true
                                ? 'text-emerald-400'
                                : isCorrect === false
                                ? 'text-red-400'
                                : 'text-indigo-300'
                            }`}
                          >
                            {displayAns}
                          </span>
                        </div>

                        {q.questionType === 'TEXT' ? (
                          <p className="text-[11px] text-slate-400">
                            Expected:{' '}
                            <span className="text-emerald-300">
                              {q.expectedTextAnswer?.trim() || 'Manual Review'}
                            </span>
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-400">
                            Correct Option:{' '}
                            <span className="text-emerald-300">
                              {q.options?.[q.correctOptionIndex]}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-end gap-3 pt-2 border-t border-slate-800">
                <div className="flex-1">
                  <label className="block text-xs text-slate-400 mb-1">Update Final Score</label>
                  <input
                    type="number"
                    step="0.5"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm"
                    value={manualScore}
                    onChange={(e) => setManualScore(e.target.value)}
                  />
                </div>
                <button
                  onClick={handleManualScoreSave}
                  className="bg-indigo-600 hover:bg-indigo-500 px-5 py-2 rounded-lg text-sm font-semibold cursor-pointer"
                >
                  Save &amp; Publish Marks
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
