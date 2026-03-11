// backend/db.js
const mysql = require('mysql2');

const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',       // change if you created a custom user
  password: 'Pilla@123', // your MySQL password
  database: 'petdb'
});

db.connect((err) => {
  if (err) {
    console.error(' Database connection failed:', err);
  } else {
    console.log(' Connected to MySQL Database');
  }
});

module.exports = db;
