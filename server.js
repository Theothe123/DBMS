const express = require("express");
const cors = require("cors");
const path = require("path");
const { randomUUID } = require("crypto");
require("dotenv").config();
const mysql = require("mysql2/promise");

const app = express();
const PORT = process.env.PORT || 5001;
const db = mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "ecocampus_reports",
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true
});

app.use(cors());
app.use(express.json());


function toApiReport(row) {
    return {
        id: row.id, title: row.title, category: row.category, location: row.location,
        priority: row.priority, description: row.description, status: row.status,
        createdAt: new Date(`${row.created_at.replace(" ", "T")}Z`).toISOString()
    };
}

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "..", "index.html"));
});

app.get("/api/health", async (req, res) => {
    try {
        await db.query("SELECT 1");
        res.json({ message: "EcoCampus API is working", status: "OK", database: "mysql" });
    } catch (error) {
        res.status(503).json({ message: "MySQL connection failed", status: "ERROR" });
    }
});

app.get("/api/reports", async (req, res, next) => {
    try {
        const [rows] = await db.query("SELECT * FROM reports ORDER BY created_at DESC");
        res.json(rows.map(toApiReport));
    } catch (error) { next(error); }
});

app.get("/api/dashboard", async (req, res, next) => {
    try {
        const [[stats]] = await db.query(`SELECT COUNT(*) AS totalReports,
            COALESCE(SUM(status <> 'Resolved'), 0) AS openRequests,
            COALESCE(SUM(status <> 'Resolved' AND priority IN ('High', 'Urgent')), 0) AS needsAttention,
            COALESCE(SUM(status = 'Resolved'), 0) AS resolvedReports,
            COALESCE(SUM(status = 'Pending'), 0) AS awaitingReview FROM reports`);
        const totalReports = Number(stats.totalReports);
        const resolvedReports = Number(stats.resolvedReports);
        res.json({ totalReports, resolvedReports, openRequests: Number(stats.openRequests),
            needsAttention: Number(stats.needsAttention), awaitingReview: Number(stats.awaitingReview),
            resolutionRate: totalReports === 0 ? 0 : Math.round((resolvedReports / totalReports) * 100) });
    } catch (error) { next(error); }
});

app.post("/api/reports", async (req, res, next) => {
    const { title, category, location, priority, description } = req.body;

    if (
        typeof title !== "string" || !title.trim() ||
        typeof category !== "string" || !category.trim() ||
        typeof location !== "string" || !location.trim() ||
        typeof description !== "string" || !description.trim()
    ) {
        return res.status(400).json({
            message: "Please fill in all required fields."
        });
    }

    const allowedPriorities = ["Low", "Medium", "High", "Urgent"];
    const chosenPriority = allowedPriorities.includes(priority) ? priority : "Medium";

    const newReport = {
        id: randomUUID(),
        title: title.trim(),
        category: category.trim(),
        location: location.trim(),
        priority: chosenPriority,
        description: description.trim(),
        status: "Pending",
        createdAt: new Date().toISOString()
    };

    try {
        await db.execute(`INSERT INTO reports (id, title, category, location, priority, description, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [newReport.id, newReport.title, newReport.category, newReport.location,
            newReport.priority, newReport.description, newReport.status, newReport.createdAt.slice(0, 19).replace("T", " ")]);
        res.status(201).json({ message: "Your campus issue has been submitted successfully!", report: newReport });
    } catch (error) { next(error); }
});

app.put("/api/reports/:id", async (req, res, next) => {
    const { status } = req.body;
    const allowedStatuses = ["Pending", "In Progress", "Resolved"];

    if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ message: "Invalid report status." });
    }

    try {
        const [result] = await db.execute("UPDATE reports SET status = ? WHERE id = ?", [status, req.params.id]);
        if (!result.affectedRows) return res.status(404).json({ message: "Report not found." });
        const [rows] = await db.execute("SELECT * FROM reports WHERE id = ?", [req.params.id]);
        res.json({ message: "Report status updated successfully!", report: toApiReport(rows[0]) });
    } catch (error) { next(error); }
});

app.use((error, req, res, next) => {
    console.error(error);
    res.status(error.code === "ER_NO_SUCH_TABLE" ? 503 : 500).json({
        message: error.code === "ER_NO_SUCH_TABLE" ? "Reports table is missing. Run npm run db:setup in the backend folder." : "Database request failed. Check backend/.env."
    });
});

app.listen(PORT, () => {
    console.log("--------------------------------");
    console.log("  EcoCampus Backend Started!");
    console.log("--------------------------------");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`API: http://localhost:${PORT}/api`);
    console.log("--------------------------------");
});
