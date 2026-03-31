# Academic Management Application

This is a full-stack web application for managing semester academic activities and communication between teachers, students, and parents.

## Features

- Semester planning: lesson plans, study materials, assignments
- Automatic record sheet generation
- Attendance management with day-wise and student-wise stats
- Automatic absence and low-attendance notifications
- Student-teacher chat support for absent students
- Timetable and classroom information

## Tech Stack

- Node.js + Express
- SQLite (local file database: `academic.db`)
- HTML/CSS/JavaScript frontend

## Run Locally

1. Install dependencies:

```bash
npm install
```

2. Start the app:

```bash
npm start
```

3. Open in browser:

`http://localhost:4000`

## Notes

- Seed users (teachers/students/parents) are auto-created on first run.
- Notifications are generated automatically when a student is marked absent or attendance falls below 75%.
