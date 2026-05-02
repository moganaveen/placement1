/**
 * Seed Runner — creates tables and inserts demo data using SQLite
 */
const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, '..', 'placement.db');

async function run() {
    // Delete existing database to start fresh
    const fs = require('fs');
    if (fs.existsSync(DB_PATH)) {
        fs.unlinkSync(DB_PATH);
        console.log('🗑️  Old database removed');
    }

    const db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');

    console.log('📦 Creating tables...');

    db.exec(`
        CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            department TEXT NOT NULL DEFAULT 'CSE',
            cgpa REAL DEFAULT 0.0,
            marks_10th REAL DEFAULT 0.0,
            marks_12th REAL DEFAULT 0.0,
            phone TEXT DEFAULT NULL,
            resume_path TEXT DEFAULT NULL,
            is_verified INTEGER DEFAULT 1,
            is_placed INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS companies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password TEXT NOT NULL,
            website TEXT DEFAULT NULL,
            description TEXT,
            logo_url TEXT DEFAULT NULL,
            is_verified INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company_id INTEGER NOT NULL,
            role TEXT NOT NULL,
            description TEXT,
            package_lpa REAL DEFAULT 0.0,
            cgpa_requirement REAL DEFAULT 0.0,
            department TEXT DEFAULT NULL,
            skills_required TEXT,
            vacancies INTEGER DEFAULT 1,
            last_date TEXT DEFAULT NULL,
            is_approved INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS applications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            job_id INTEGER NOT NULL,
            status TEXT DEFAULT 'pending',
            applied_at TEXT DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(student_id, job_id),
            FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
            FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            user_role TEXT NOT NULL,
            message TEXT NOT NULL,
            is_read INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
    `);
    console.log('✅ Tables created');

    // Hash passwords
    const adminHash = bcrypt.hashSync('admin123', 10);
    const studentHash = bcrypt.hashSync('student123', 10);
    const companyHash = bcrypt.hashSync('company123', 10);

    // Insert admin
    db.prepare('INSERT INTO admins (username, email, password) VALUES (?, ?, ?)').run('Placement Officer', 'admin@placement.com', adminHash);
    console.log('✅ Admin seeded');

    // Insert students
    const insertStudent = db.prepare('INSERT INTO students (name, email, password, department, cgpa, marks_10th, marks_12th, phone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    insertStudent.run('Rahul Sharma', 'rahul@student.com', studentHash, 'CSE', 8.5, 92.00, 88.50, '9876543210');
    insertStudent.run('Priya Patel', 'priya@student.com', studentHash, 'ECE', 7.2, 85.00, 78.00, '9876543211');
    insertStudent.run('Amit Kumar', 'amit@student.com', studentHash, 'IT', 9.1, 95.00, 91.00, '9876543212');
    insertStudent.run('Sneha Reddy', 'sneha@student.com', studentHash, 'CSE', 6.8, 80.00, 75.00, '9876543213');
    insertStudent.run('Vikram Singh', 'vikram@student.com', studentHash, 'ME', 7.9, 88.00, 82.00, '9876543214');
    console.log('✅ 5 students seeded');

    // Insert companies
    const insertCompany = db.prepare('INSERT INTO companies (company_name, email, password, website, description, is_verified) VALUES (?, ?, ?, ?, ?, ?)');
    insertCompany.run('TCS', 'hr@tcs.com', companyHash, 'https://www.tcs.com', 'Tata Consultancy Services - Leading IT services company', 1);
    insertCompany.run('Infosys', 'hr@infosys.com', companyHash, 'https://www.infosys.com', 'Global leader in next-generation digital services', 1);
    insertCompany.run('Wipro', 'hr@wipro.com', companyHash, 'https://www.wipro.com', 'Leading technology services and consulting company', 1);
    insertCompany.run('Google', 'hr@google.com', companyHash, 'https://www.google.com', 'Multinational technology company specializing in internet services', 0);
    insertCompany.run('Microsoft', 'hr@microsoft.com', companyHash, 'https://www.microsoft.com', 'American multinational technology corporation', 1);
    console.log('✅ 5 companies seeded');

    // Insert jobs
    const insertJob = db.prepare('INSERT INTO jobs (company_id, role, description, package_lpa, cgpa_requirement, department, skills_required, vacancies, last_date, is_approved) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    insertJob.run(1, 'Software Developer', 'Develop and maintain enterprise applications using Java and Spring Boot', 7.50, 7.0, 'CSE,IT', 'Java, Spring Boot, SQL, REST APIs', 15, '2026-05-07', 1);
    insertJob.run(2, 'Systems Engineer', 'Work on cutting-edge technology solutions for global clients', 6.50, 6.5, 'CSE,ECE,IT', 'C++, Python, Linux, Networking', 20, '2026-05-02', 1);
    insertJob.run(3, 'Project Engineer', 'End-to-end project delivery and client management', 6.00, 6.0, '', 'Communication, Problem Solving, Any Programming Language', 10, '2026-04-27', 1);
    insertJob.run(5, 'SDE Intern', 'Software Development Engineer internship with PPO possibility', 18.00, 8.0, 'CSE', 'DSA, System Design, C++/Java/Python', 5, '2026-04-22', 1);
    insertJob.run(4, 'Cloud Engineer', 'Design and implement cloud infrastructure solutions', 25.00, 8.5, 'CSE,IT', 'AWS, Docker, Kubernetes, Terraform', 3, '2026-05-12', 0);
    console.log('✅ 5 jobs seeded');

    // Insert applications
    const insertApp = db.prepare('INSERT INTO applications (student_id, job_id, status) VALUES (?, ?, ?)');
    insertApp.run(1, 1, 'shortlisted');
    insertApp.run(1, 4, 'pending');
    insertApp.run(3, 1, 'pending');
    insertApp.run(3, 4, 'shortlisted');
    insertApp.run(2, 2, 'selected');
    console.log('✅ 5 applications seeded');

    // Update Priya as placed (since she was selected)
    db.prepare('UPDATE students SET is_placed = 1 WHERE id = 2').run();

    // Insert notifications
    const insertNotif = db.prepare('INSERT INTO notifications (user_id, user_role, message) VALUES (?, ?, ?)');
    insertNotif.run(1, 'student', 'You have been shortlisted by TCS for Software Developer role!');
    insertNotif.run(2, 'student', 'Congratulations! You have been selected by Infosys.');
    insertNotif.run(1, 'admin', 'Google has registered and is pending verification.');
    insertNotif.run(1, 'company', 'Your job posting for Software Developer has been approved.');
    console.log('✅ Notifications seeded');

    db.close();
    console.log('\n🎉 Database seeded successfully!');
    console.log('Login credentials:');
    console.log('  Admin:   admin@placement.com / admin123');
    console.log('  Student: rahul@student.com / student123');
    console.log('  Company: hr@tcs.com / company123');
}

run().catch(err => {
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
});
