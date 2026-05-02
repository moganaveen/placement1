-- Seed data for College Placement Portal
USE placement_portal;

-- Default admin (password: admin123)
INSERT INTO admins (username, email, password) VALUES
('Placement Officer', 'admin@placement.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa');

-- Sample students (password: student123)
INSERT INTO students (name, email, password, department, cgpa, marks_10th, marks_12th, phone) VALUES
('Rahul Sharma', 'rahul@student.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'CSE', 8.5, 92.00, 88.50, '9876543210'),
('Priya Patel', 'priya@student.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'ECE', 7.2, 85.00, 78.00, '9876543211'),
('Amit Kumar', 'amit@student.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'IT', 9.1, 95.00, 91.00, '9876543212'),
('Sneha Reddy', 'sneha@student.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'CSE', 6.8, 80.00, 75.00, '9876543213'),
('Vikram Singh', 'vikram@student.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'ME', 7.9, 88.00, 82.00, '9876543214');

-- Sample companies (password: company123)
INSERT INTO companies (company_name, email, password, website, description, is_verified) VALUES
('TCS', 'hr@tcs.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'https://www.tcs.com', 'Tata Consultancy Services - Leading IT services company', 1),
('Infosys', 'hr@infosys.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'https://www.infosys.com', 'Global leader in next-generation digital services', 1),
('Wipro', 'hr@wipro.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'https://www.wipro.com', 'Leading technology services and consulting company', 1),
('Google', 'hr@google.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'https://www.google.com', 'Multinational technology company specializing in internet services', 0),
('Microsoft', 'hr@microsoft.com', '$2a$10$8K1p/a0dR1xqM8k.8Apsqe0Z1nGQ1r0K3q5y0fVj3q1Q0vR9J6yKa', 'https://www.microsoft.com', 'American multinational technology corporation', 1);

-- Sample jobs
INSERT INTO jobs (company_id, role, description, package_lpa, cgpa_requirement, department, skills_required, vacancies, last_date, is_approved) VALUES
(1, 'Software Developer', 'Develop and maintain enterprise applications using Java and Spring Boot', 7.50, 7.0, 'CSE,IT', 'Java, Spring Boot, SQL, REST APIs', 15, DATE_ADD(CURDATE(), INTERVAL 30 DAY), 1),
(2, 'Systems Engineer', 'Work on cutting-edge technology solutions for global clients', 6.50, 6.5, 'CSE,ECE,IT', 'C++, Python, Linux, Networking', 20, DATE_ADD(CURDATE(), INTERVAL 25 DAY), 1),
(3, 'Project Engineer', 'End-to-end project delivery and client management', 6.00, 6.0, NULL, 'Communication, Problem Solving, Any Programming Language', 10, DATE_ADD(CURDATE(), INTERVAL 20 DAY), 1),
(5, 'SDE Intern', 'Software Development Engineer internship with PPO possibility', 18.00, 8.0, 'CSE', 'DSA, System Design, C++/Java/Python', 5, DATE_ADD(CURDATE(), INTERVAL 15 DAY), 1),
(4, 'Cloud Engineer', 'Design and implement cloud infrastructure solutions', 25.00, 8.5, 'CSE,IT', 'AWS, Docker, Kubernetes, Terraform', 3, DATE_ADD(CURDATE(), INTERVAL 35 DAY), 0);

-- Sample applications
INSERT INTO applications (student_id, job_id, status) VALUES
(1, 1, 'shortlisted'),
(1, 4, 'pending'),
(3, 1, 'pending'),
(3, 4, 'shortlisted'),
(2, 2, 'selected');

-- Sample notifications
INSERT INTO notifications (user_id, user_role, message) VALUES
(1, 'student', 'You have been shortlisted by TCS for Software Developer role!'),
(2, 'student', 'Congratulations! You have been selected by Infosys.'),
(1, 'admin', 'Google has registered and is pending verification.'),
(1, 'company', 'Your job posting for Software Developer has been approved.');
