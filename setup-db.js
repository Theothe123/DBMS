require('dotenv').config();
const mysql = require('mysql2/promise');

async function setup() {
  const database = process.env.DB_NAME || 'ecocampus_reports';
  if (!/^[a-zA-Z0-9_]+$/.test(database)) {
    throw new Error('DB_NAME may contain only letters, numbers, and underscores.');
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
  });

  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await connection.changeUser({ database });
    await connection.query(`CREATE TABLE IF NOT EXISTS reports (
      id CHAR(36) NOT NULL PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      category VARCHAR(100) NOT NULL,
      location VARCHAR(200) NOT NULL,
      priority ENUM('Low', 'Medium', 'High', 'Urgent') NOT NULL DEFAULT 'Medium',
      description TEXT NOT NULL,
      status ENUM('Pending', 'In Progress', 'Resolved') NOT NULL DEFAULT 'Pending',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_reports_created_at (created_at),
      INDEX idx_reports_status (status)
    ) ENGINE=InnoDB`);
    console.log(`Database '${database}' and reports table are ready.`);
  } finally {
    await connection.end();
  }
}

setup().catch(error => {
  console.error(`Database setup failed: ${error.message}`);
  process.exitCode = 1;
});
