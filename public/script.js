const api = {
  get: async (url) => (await fetch(url)).json(),
  post: async (url, payload) =>
    (await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    })).json()
};

const byId = (id) => document.getElementById(id);

let users = [];
const ATTENDANCE_THRESHOLD = 75;

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

async function loadUsers() {
  users = await api.get("/api/users");

  const students = users.filter((u) => u.role === "student");
  const teachers = users.filter((u) => u.role === "teacher");

  byId("attendanceForm").innerHTML = `
    <input type="date" name="date" required />
    <select name="studentId">${students
      .map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`)
      .join("")}</select>
    <select name="status">
      <option value="present">Present</option>
      <option value="absent">Absent</option>
    </select>
    <button type="submit">Save Attendance</button>
  `;

  byId("chatForm").innerHTML = `
    <select name="fromUserId">${students
      .map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (Student)</option>`)
      .join("")}${teachers
    .map((t) => `<option value="${t.id}">${escapeHtml(t.name)} (Teacher)</option>`)
    .join("")}</select>
    <select name="toUserId">${users
      .map((u) => `<option value="${u.id}">${escapeHtml(u.name)} (${u.role})</option>`)
      .join("")}</select>
    <input type="text" name="message" placeholder="Message..." required />
    <button type="submit">Send</button>
  `;
}

function setupRoleTabs() {
  const buttons = document.querySelectorAll(".tab-btn");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const target = btn.dataset.role;
      document.querySelectorAll(".role-panel").forEach((panel) => {
        panel.classList.remove("active");
      });
      byId(target).classList.add("active");
    });
  });
}

function bindSimpleForm(formId, endpoint, mapper, onDone) {
  const form = byId(formId);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const formData = new FormData(form);
    const payload = mapper(formData);
    await api.post(endpoint, payload);
    form.reset();
    if (onDone) onDone();
  });
}

async function refreshAttendanceStats() {
  const data = await api.get("/api/attendance-stats");
  const html = [
    "<h4>Date-wise Attendance Details</h4>",
    ...data.byDate.map(
      (d) => `<div class="item">${d.date} - Present: ${d.present_count}/${d.total_count}</div>`
    ),
    "<h4>Attendance Percentage Monitoring</h4>",
    ...data.byStudent.map((s) => {
      const warning = s.percentage < ATTENDANCE_THRESHOLD ? " - BELOW THRESHOLD" : "";
      return `<div class="item">${escapeHtml(s.name)}: ${s.percentage}%${warning}</div>`;
    })
  ];
  byId("attendanceStats").innerHTML = html.join("");

  byId("studentAttendance").innerHTML = data.byStudent
    .map((s) => {
      const warning =
        s.percentage < ATTENDANCE_THRESHOLD
          ? `<span>Warning: below ${ATTENDANCE_THRESHOLD}%</span>`
          : "<span>Within required percentage</span>";
      return `<div class="item"><strong>${escapeHtml(
        s.name
      )}</strong><br/>Present: ${s.present_count} / ${s.total_count}<br/>Attendance: ${
        s.percentage
      }%<br/>${warning}</div>`;
    })
    .join("");

  byId("parentAttendance").innerHTML = data.byStudent
    .map(
      (s) =>
        `<div class="item"><strong>${escapeHtml(s.name)}</strong>: ${s.percentage}% attendance</div>`
    )
    .join("");
}

async function refreshChat() {
  const rows = await api.get("/api/chat");
  byId("chatList").innerHTML = rows
    .slice(0, 15)
    .map(
      (c) =>
        `<div class="item"><strong>${escapeHtml(c.from_name)}</strong> to <strong>${escapeHtml(
          c.to_name
        )}</strong>: ${escapeHtml(c.message)} <br/><small>${c.created_at}</small></div>`
    )
    .join("");
}

async function refreshTimetable() {
  const rows = await api.get("/api/timetable");
  const timetableHtml = rows
    .map(
      (t) =>
        `<div class="item"><strong>${t.day}</strong> ${t.start_time}-${t.end_time} | ${escapeHtml(
          t.subject
        )} | Room: ${escapeHtml(t.classroom)}</div>`
    )
    .join("");
  byId("timetableList").innerHTML = timetableHtml;
  byId("studentTimetable").innerHTML = timetableHtml;
}

async function refreshNotifications() {
  const rows = await api.get("/api/notifications");
  byId("notificationsList").innerHTML = rows
    .slice(0, 20)
    .map(
      (n) =>
        `<div class="item"><strong>${n.type}</strong>: ${escapeHtml(n.message)}<br/><small>${n.created_at}</small></div>`
    )
    .join("");
}

async function refreshRecordSheet() {
  const data = await api.get("/api/record-sheet");
  byId("recordSheet").textContent = JSON.stringify(data, null, 2);
}

async function refreshStudentContent() {
  const materials = await api.get("/api/materials");
  const assignments = await api.get("/api/assignments");

  byId("studentMaterials").innerHTML = materials
    .map(
      (m) =>
        `<div class="item"><strong>${escapeHtml(m.title)}</strong> (${m.date})<br/>${escapeHtml(
          m.description
        )}${m.link ? `<br/><a href="${escapeHtml(m.link)}" target="_blank">Open Link</a>` : ""}</div>`
    )
    .join("");

  byId("studentAssignments").innerHTML = assignments
    .map(
      (a) =>
        `<div class="item"><strong>${escapeHtml(a.title)}</strong> (${a.date})<br/>${escapeHtml(
          a.description
        )}<br/>Due: ${a.due_date || "N/A"}</div>`
    )
    .join("");
}

async function init() {
  setupRoleTabs();
  await loadUsers();

  bindSimpleForm(
    "lessonPlanForm",
    "/api/lesson-plans",
    (fd) => ({
      date: fd.get("date"),
      topic: fd.get("topic"),
      description: fd.get("description")
    }),
    async () => {
      await refreshStudentContent();
      await refreshRecordSheet();
    }
  );

  bindSimpleForm(
    "materialForm",
    "/api/materials",
    (fd) => ({
      date: fd.get("date"),
      title: fd.get("title"),
      description: fd.get("description"),
      link: fd.get("link")
    }),
    async () => {
      await refreshStudentContent();
      await refreshRecordSheet();
    }
  );

  bindSimpleForm(
    "assignmentForm",
    "/api/assignments",
    (fd) => ({
      date: fd.get("date"),
      title: fd.get("title"),
      description: fd.get("description"),
      dueDate: fd.get("dueDate")
    }),
    async () => {
      await refreshStudentContent();
      await refreshRecordSheet();
    }
  );

  bindSimpleForm(
    "attendanceForm",
    "/api/attendance",
    (fd) => ({
      date: fd.get("date"),
      studentId: Number(fd.get("studentId")),
      status: fd.get("status")
    }),
    async () => {
      await refreshAttendanceStats();
      await refreshNotifications();
      await refreshRecordSheet();
    }
  );

  bindSimpleForm(
    "chatForm",
    "/api/chat",
    (fd) => ({
      fromUserId: Number(fd.get("fromUserId")),
      toUserId: Number(fd.get("toUserId")),
      message: fd.get("message")
    }),
    refreshChat
  );

  bindSimpleForm(
    "timetableForm",
    "/api/timetable",
    (fd) => ({
      day: fd.get("day"),
      startTime: fd.get("startTime"),
      endTime: fd.get("endTime"),
      subject: fd.get("subject"),
      classroom: fd.get("classroom")
    }),
    refreshTimetable
  );

  byId("refreshRecordBtn").addEventListener("click", refreshRecordSheet);

  await refreshAttendanceStats();
  await refreshChat();
  await refreshTimetable();
  await refreshNotifications();
  await refreshStudentContent();
  await refreshRecordSheet();
}

init();
