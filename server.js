const express = require("express");
const cors = require("cors");
const path = require("path");
const dayjs = require("dayjs");
const sqlite3 = require("sqlite3").verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const db = new sqlite3.Database(path.join(__dirname, "academic.db"));

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) return reject(err);
      resolve({ id: this.lastID, changes: this.changes });
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

async function initDb() {
  await run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('teacher', 'student', 'parent')),
    parent_of_student_id INTEGER
  )`);

  await run(`CREATE TABLE IF NOT EXISTS lesson_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    topic TEXT NOT NULL,
    description TEXT
  )`);

  await run(`CREATE TABLE IF NOT EXISTS materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    link TEXT
  )`);

  await run(`CREATE TABLE IF NOT EXISTS assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    due_date TEXT
  )`);

  await run(`CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    student_id INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('present','absent')),
    UNIQUE(date, student_id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    from_user_id INTEGER NOT NULL,
    to_user_id INTEGER NOT NULL,
    message TEXT NOT NULL
  )`);

  await run(`CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    student_id INTEGER NOT NULL,
    parent_id INTEGER,
    type TEXT NOT NULL,
    message TEXT NOT NULL
  )`);

  await run(`CREATE TABLE IF NOT EXISTS timetable (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    day TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    subject TEXT NOT NULL,
    classroom TEXT NOT NULL
  )`);

  const existingTeachers = await get(
    "SELECT COUNT(*) AS count FROM users WHERE role='teacher'"
  );
  if (!existingTeachers || existingTeachers.count === 0) {
    await run(
      "INSERT INTO users(name, role) VALUES ('Dr. Rao','teacher'), ('Anita','teacher')"
    );
  }

  const existingStudents = await all("SELECT id FROM users WHERE role='student'");
  if (existingStudents.length === 0) {
    await run(
      "INSERT INTO users(name, role) VALUES ('Rahul','student'), ('Meena','student'), ('Isha','student')"
    );
  }

  const students = await all("SELECT id, name FROM users WHERE role='student' ORDER BY id");
  const existingParents = await all("SELECT id, parent_of_student_id FROM users WHERE role='parent'");

  if (existingParents.length === 0) {
    for (const student of students) {
      await run(
        "INSERT INTO users(name, role, parent_of_student_id) VALUES (?,?,?)",
        [`Parent of ${student.name}`, "parent", student.id]
      );
    }
  }
}

function isBelowThreshold(percent, threshold = 75) {
  return percent < threshold;
}

async function calculateAttendancePercent(studentId) {
  const totals = await get(
    `SELECT
      SUM(CASE WHEN status='present' THEN 1 ELSE 0 END) AS presentCount,
      COUNT(*) AS totalCount
     FROM attendance
     WHERE student_id=?`,
    [studentId]
  );
  if (!totals || !totals.totalCount) return 0;
  return (totals.presentCount / totals.totalCount) * 100;
}

async function createAbsenceNotifications(studentId, date) {
  const student = await get("SELECT * FROM users WHERE id=? AND role='student'", [studentId]);
  if (!student) return;
  const parent = await get(
    "SELECT * FROM users WHERE role='parent' AND parent_of_student_id=?",
    [studentId]
  );

  const message = `Absence Alert: ${student.name} is absent on ${date}.`;
  const createdAt = dayjs().format("YYYY-MM-DD HH:mm:ss");

  await run(
    "INSERT INTO notifications(created_at, student_id, parent_id, type, message) VALUES (?,?,?,?,?)",
    [createdAt, studentId, parent ? parent.id : null, "absence", message]
  );
}

async function createLowAttendanceNotifications(studentId, percentage) {
  const student = await get("SELECT * FROM users WHERE id=? AND role='student'", [studentId]);
  if (!student) return;
  const parent = await get(
    "SELECT * FROM users WHERE role='parent' AND parent_of_student_id=?",
    [studentId]
  );
  const message = `Low Attendance Alert: ${student.name}'s attendance is ${percentage.toFixed(
    2
  )}% (below 75%).`;
  const createdAt = dayjs().format("YYYY-MM-DD HH:mm:ss");
  await run(
    "INSERT INTO notifications(created_at, student_id, parent_id, type, message) VALUES (?,?,?,?,?)",
    [createdAt, studentId, parent ? parent.id : null, "low-attendance", message]
  );
}

app.get("/api/users", async (req, res) => {
  try {
    const rows = await all("SELECT * FROM users ORDER BY role, id");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/lesson-plans", async (req, res) => {
  try {
    const { date, topic, description } = req.body;
    const result = await run(
      "INSERT INTO lesson_plans(date, topic, description) VALUES (?,?,?)",
      [date, topic, description || ""]
    );
    res.json({ id: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/lesson-plans", async (req, res) => {
  try {
    res.json(await all("SELECT * FROM lesson_plans ORDER BY date DESC, id DESC"));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/materials", async (req, res) => {
  try {
    const { date, title, description, link } = req.body;
    const result = await run(
      "INSERT INTO materials(date, title, description, link) VALUES (?,?,?,?)",
      [date, title, description || "", link || ""]
    );
    res.json({ id: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/materials", async (req, res) => {
  try {
    res.json(await all("SELECT * FROM materials ORDER BY date DESC, id DESC"));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/assignments", async (req, res) => {
  try {
    const { date, title, description, dueDate } = req.body;
    const result = await run(
      "INSERT INTO assignments(date, title, description, due_date) VALUES (?,?,?,?)",
      [date, title, description || "", dueDate || ""]
    );
    res.json({ id: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/assignments", async (req, res) => {
  try {
    res.json(await all("SELECT * FROM assignments ORDER BY date DESC, id DESC"));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/attendance", async (req, res) => {
  try {
    const { date, studentId, status } = req.body;
    await run(
      `INSERT INTO attendance(date, student_id, status) VALUES (?,?,?)
       ON CONFLICT(date, student_id) DO UPDATE SET status=excluded.status`,
      [date, studentId, status]
    );

    if (status === "absent") {
      await createAbsenceNotifications(studentId, date);
    }

    const percentage = await calculateAttendancePercent(studentId);
    if (isBelowThreshold(percentage, 75)) {
      await createLowAttendanceNotifications(studentId, percentage);
    }

    res.json({ ok: true, percentage: Number(percentage.toFixed(2)) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/attendance", async (req, res) => {
  try {
    const rows = await all(
      `SELECT a.*, u.name AS student_name
       FROM attendance a
       JOIN users u ON u.id = a.student_id
       ORDER BY a.date DESC, a.id DESC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/attendance-stats", async (req, res) => {
  try {
    const byDate = await all(
      `SELECT date,
              SUM(CASE WHEN status='present' THEN 1 ELSE 0 END) AS present_count,
              COUNT(*) AS total_count
       FROM attendance
       GROUP BY date
       ORDER BY date DESC`
    );

    const byStudent = await all(
      `SELECT u.id AS student_id, u.name,
              SUM(CASE WHEN a.status='present' THEN 1 ELSE 0 END) AS present_count,
              COUNT(a.id) AS total_count
       FROM users u
       LEFT JOIN attendance a ON a.student_id = u.id
       WHERE u.role='student'
       GROUP BY u.id, u.name
       ORDER BY u.name`
    );

    const studentPercentages = byStudent.map((s) => ({
      ...s,
      percentage: s.total_count ? Number(((s.present_count / s.total_count) * 100).toFixed(2)) : 0
    }));

    res.json({ byDate, byStudent: studentPercentages });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const { fromUserId, toUserId, message } = req.body;
    const createdAt = dayjs().format("YYYY-MM-DD HH:mm:ss");
    const result = await run(
      "INSERT INTO chat_messages(created_at, from_user_id, to_user_id, message) VALUES (?,?,?,?)",
      [createdAt, fromUserId, toUserId, message]
    );
    res.json({ id: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/chat", async (req, res) => {
  try {
    const rows = await all(
      `SELECT c.*,
              u1.name AS from_name,
              u2.name AS to_name
       FROM chat_messages c
       JOIN users u1 ON u1.id=c.from_user_id
       JOIN users u2 ON u2.id=c.to_user_id
       ORDER BY c.created_at DESC, c.id DESC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/timetable", async (req, res) => {
  try {
    const { day, startTime, endTime, subject, classroom } = req.body;
    const result = await run(
      "INSERT INTO timetable(day, start_time, end_time, subject, classroom) VALUES (?,?,?,?,?)",
      [day, startTime, endTime, subject, classroom]
    );
    res.json({ id: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/timetable", async (req, res) => {
  try {
    res.json(
      await all(
        "SELECT * FROM timetable ORDER BY CASE day WHEN 'Monday' THEN 1 WHEN 'Tuesday' THEN 2 WHEN 'Wednesday' THEN 3 WHEN 'Thursday' THEN 4 WHEN 'Friday' THEN 5 WHEN 'Saturday' THEN 6 WHEN 'Sunday' THEN 7 ELSE 8 END, start_time"
      )
    );
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/notifications", async (req, res) => {
  try {
    const rows = await all(
      `SELECT n.*, s.name AS student_name, p.name AS parent_name
       FROM notifications n
       LEFT JOIN users s ON s.id=n.student_id
       LEFT JOIN users p ON p.id=n.parent_id
       ORDER BY n.created_at DESC, n.id DESC`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/record-sheet", async (req, res) => {
  try {
    const attendanceByDate = await all(
      `SELECT date,
              GROUP_CONCAT(u.name || ':' || a.status, ', ') AS attendance_details,
              SUM(CASE WHEN a.status='present' THEN 1 ELSE 0 END) AS students_present
       FROM attendance a
       JOIN users u ON u.id=a.student_id
       GROUP BY date
       ORDER BY date`
    );

    const lessonPlans = await all("SELECT * FROM lesson_plans ORDER BY date");
    const materials = await all("SELECT * FROM materials ORDER BY date");
    const assignments = await all("SELECT * FROM assignments ORDER BY date");

    res.json({
      generatedAt: dayjs().format("YYYY-MM-DD HH:mm:ss"),
      attendanceByDate,
      lessonPlans,
      materials,
      assignments
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Academic Management App running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to initialize database", err);
    process.exit(1);
  });
