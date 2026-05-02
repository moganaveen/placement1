/**
 * Admin Dashboard Logic
 */
let allStudents = [], allCompanies = [], allJobs = [], allApplications = [];

document.addEventListener('DOMContentLoaded', () => {
    if (!requireAuth('admin')) return;
    const user = Api.getUser();
    if (user) {
        document.getElementById('userName').textContent = user.username || user.name || 'Admin';
        document.getElementById('userAvatar').textContent = getInitials(user.username || 'Admin');
    }
    document.getElementById('headerDate').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    loadDashboard();
    loadNotifCount();
});

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebarOverlay').classList.toggle('show');
}

function showPanel(name) {
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.getElementById('panel-' + name).classList.add('active');
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    event.currentTarget.classList.add('active');
    const titles = { dashboard: 'Dashboard', students: 'Manage Students', companies: 'Manage Companies', jobs: 'Manage Jobs', applications: 'All Applications', reports: 'Performance Reports', email: 'Email Services', notifications: 'Notifications', announcements: 'Notice Board', support: 'Support Tickets' };
    document.getElementById('pageTitle').textContent = titles[name] || name;
    if (name === 'students') loadStudents();
    if (name === 'companies') loadCompanies();
    if (name === 'jobs') loadJobs();
    if (name === 'applications') loadApplications();
    if (name === 'reports') loadReports();
    if (name === 'email') loadEmailStats();
    if (name === 'notifications') loadNotifications();
    if (name === 'support') loadTickets();
    if (name === 'announcements') loadAnnouncements();
    if (window.innerWidth <= 768) toggleSidebar();
}

// ... rest of functions ...

async function loadAnnouncements() {
    try {
        const data = await Api.get('/admin/announcements');
        document.getElementById('announcementsBody').innerHTML = data.length ? data.map(a => `
            <tr>
                <td><strong>${escapeHtml(a.title)}</strong><br><small style="color:var(--text-muted)">${escapeHtml(a.content.substring(0, 50))}...</small></td>
                <td><span class="badge ${a.target_role === 'all' ? 'badge-primary' : (a.target_role === 'student' ? 'badge-info' : 'badge-warning')}">${a.target_role.toUpperCase()}</span></td>
                <td>${formatDate(a.created_at)}</td>
                <td>
                    <button class="btn btn-danger btn-sm" onclick="deleteAnnouncement(${a.id})">🗑️ Delete</button>
                </td>
            </tr>
        `).join('') : '<tr><td colspan="4" class="empty-state">No announcements posted yet.</td></tr>';
    } catch (err) { showToast(err.message, 'error'); }
}

function openAnnouncementModal() {
    document.getElementById('announcementForm').reset();
    document.getElementById('announcementModal').style.display = 'flex';
}

async function submitAnnouncement() {
    const title = document.getElementById('annTitle').value.trim();
    const content = document.getElementById('annContent').value.trim();
    const target_role = document.getElementById('annTarget').value;

    if (!title || !content) return showToast('Please fill in all fields', 'warning');

    const btn = document.querySelector('#announcementModal .btn-primary');
    setButtonLoading(btn, true);
    try {
        await Api.post('/admin/announcements', { title, content, target_role });
        showToast('Announcement posted successfully', 'success');
        closeModal('announcementModal');
        loadAnnouncements();
    } catch (err) { showToast(err.message, 'error'); }
    finally { setButtonLoading(btn, false); }
}

async function deleteAnnouncement(id) {
    if (!(await confirmAction('Are you sure you want to delete this announcement?'))) return;
    try {
        await Api.delete('/admin/announcements/' + id);
        showToast('Announcement deleted', 'success');
        loadAnnouncements();
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadDashboard() {
    try {
        const stats = await Api.get('/admin/dashboard');
        document.getElementById('statsGrid').innerHTML = `
            <div class="stat-card"><div class="stat-icon" style="background:rgba(108,99,255,0.15);color:var(--primary-light);">👨‍🎓</div><div class="stat-value">${stats.totalStudents}</div><div class="stat-label">Total Students</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(0,210,255,0.15);color:var(--accent);">🏢</div><div class="stat-value">${stats.totalCompanies}</div><div class="stat-label">Verified Companies</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(16,185,129,0.15);color:var(--success);">💼</div><div class="stat-value">${stats.activeJobs}</div><div class="stat-label">Active Jobs</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(245,158,11,0.15);color:var(--warning);">📋</div><div class="stat-value">${stats.totalApplications}</div><div class="stat-label">Applications</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(239,68,68,0.15);color:var(--danger);">⏳</div><div class="stat-value">${stats.pendingJobs}</div><div class="stat-label">Pending Jobs</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(16,185,129,0.15);color:var(--success);">🎉</div><div class="stat-value">${stats.selectedApplications}</div><div class="stat-label">Selections</div></div>
        `;
        // Load recent applications
        const apps = await Api.get('/admin/applications');
        const recent = apps.slice(0, 5);
        document.getElementById('recentAppsBody').innerHTML = recent.length ? recent.map(a => `<tr>
            <td>${escapeHtml(a.student_name)}</td><td>${escapeHtml(a.company_name)}</td>
            <td>${escapeHtml(a.job_role)}</td><td>${statusBadge(a.status)}</td><td>${formatDate(a.applied_at)}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="empty-state"><p>No applications yet</p></td></tr>';
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadStudents() {
    try {
        allStudents = await Api.get('/admin/students');
        renderStudents(allStudents);
    } catch (err) { showToast(err.message, 'error'); }
}

function renderStudents(list) {
    document.getElementById('studentsBody').innerHTML = list.length ? list.map(s => `<tr>
        <td><strong>${escapeHtml(s.name)}</strong></td><td>${escapeHtml(s.email)}</td><td><span class="badge badge-primary">${s.department}</span></td>
        <td>${s.cgpa}</td><td>${verifiedBadge(s.is_verified)}</td><td>${s.is_placed ? '<span class="badge badge-selected">Placed</span>' : '<span class="badge badge-pending">Not Placed</span>'}</td>
        <td>
            <button class="btn btn-ghost btn-sm" onclick="viewStudentApplications(${s.id})" title="View Applications">📋</button>
            ${s.resume_path ? `<a href="${s.resume_path}" target="_blank" class="btn btn-ghost btn-sm" title="View Resume">📄</a>` : ''}
            <button class="btn btn-ghost btn-sm" onclick="editStudent(${s.id})" title="Edit Student">✏️</button>
            <button class="btn btn-danger btn-sm" onclick="deleteStudent(${s.id})" title="Delete Student">🗑️</button>
        </td>
    </tr>`).join('') : '<tr><td colspan="7" class="empty-state"><p>No students found</p></td></tr>';
}

function filterStudents() {
    const q = document.getElementById('searchStudents').value.toLowerCase();
    renderStudents(allStudents.filter(s => s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q) || s.department.toLowerCase().includes(q)));
}

function editStudent(id) {
    const s = allStudents.find(x => x.id === id);
    if (!s) return;
    document.getElementById('esId').value = s.id;
    document.getElementById('esName').value = s.name;
    document.getElementById('esEmail').value = s.email;
    document.getElementById('esDept').value = s.department;
    document.getElementById('esCgpa').value = s.cgpa;
    document.getElementById('es10th').value = s.marks_10th;
    document.getElementById('es12th').value = s.marks_12th;
    document.getElementById('esPhone').value = s.phone || '';
    document.getElementById('esVerified').value = s.is_verified;
    document.getElementById('editStudentModal').style.display = 'flex';
}

async function saveStudent() {
    const id = document.getElementById('esId').value;
    try {
        await Api.put('/admin/students/' + id, {
            name: document.getElementById('esName').value, email: document.getElementById('esEmail').value,
            department: document.getElementById('esDept').value, cgpa: parseFloat(document.getElementById('esCgpa').value),
            marks_10th: parseFloat(document.getElementById('es10th').value), marks_12th: parseFloat(document.getElementById('es12th').value),
            phone: document.getElementById('esPhone').value, is_verified: parseInt(document.getElementById('esVerified').value),
            is_placed: allStudents.find(s => s.id == id)?.is_placed || 0
        });
        showToast('Student updated successfully', 'success');
        closeModal('editStudentModal');
        loadStudents();
    } catch (err) { showToast(err.message, 'error'); }
}

async function deleteStudent(id) {
    if (!(await confirmAction('Delete this student? This cannot be undone.'))) return;
    try { await Api.delete('/admin/students/' + id); showToast('Student deleted', 'success'); loadStudents(); }
    catch (err) { showToast(err.message, 'error'); }
}

async function loadCompanies() {
    try {
        allCompanies = await Api.get('/admin/companies');
        document.getElementById('companiesBody').innerHTML = allCompanies.length ? allCompanies.map(c => `<tr>
            <td><strong>${escapeHtml(c.company_name)}</strong></td><td>${escapeHtml(c.email)}</td>
            <td>${c.website ? `<a href="${c.website}" target="_blank">${c.website}</a>` : '—'}</td>
            <td>${verifiedBadge(c.is_verified)}</td>
            <td><button class="btn ${c.is_verified ? 'btn-warning' : 'btn-success'} btn-sm" onclick="toggleVerify(${c.id}, ${c.is_verified ? 0 : 1})">${c.is_verified ? 'Unverify' : 'Verify'}</button>
            <button class="btn btn-danger btn-sm" onclick="deleteCompany(${c.id})">🗑️</button></td>
        </tr>`).join('') : '<tr><td colspan="5" class="empty-state"><p>No companies found</p></td></tr>';
    } catch (err) { showToast(err.message, 'error'); }
}

async function toggleVerify(id, val) {
    try { await Api.put(`/admin/companies/${id}/verify`, { is_verified: val }); showToast('Company status updated', 'success'); loadCompanies(); }
    catch (err) { showToast(err.message, 'error'); }
}

async function deleteCompany(id) {
    if (!(await confirmAction('Delete this company and all its jobs?'))) return;
    try { await Api.delete('/admin/companies/' + id); showToast('Company deleted', 'success'); loadCompanies(); }
    catch (err) { showToast(err.message, 'error'); }
}

async function loadJobs() {
    try {
        allJobs = await Api.get('/admin/jobs');
        document.getElementById('jobsBody').innerHTML = allJobs.length ? allJobs.map(j => `<tr>
            <td><strong>${escapeHtml(j.role)}</strong></td><td>${escapeHtml(j.company_name)}</td>
            <td>₹${j.package_lpa} LPA</td><td>${j.cgpa_requirement}</td><td>${j.department || 'All'}</td>
            <td>${approvedBadge(j.is_approved)}</td>
            <td><button class="btn ${j.is_approved ? 'btn-warning' : 'btn-success'} btn-sm" onclick="toggleApprove(${j.id}, ${j.is_approved ? 0 : 1})">${j.is_approved ? 'Reject' : 'Approve'}</button>
            <button class="btn btn-danger btn-sm" onclick="deleteJob(${j.id})">🗑️</button></td>
        </tr>`).join('') : '<tr><td colspan="7" class="empty-state"><p>No jobs found</p></td></tr>';
    } catch (err) { showToast(err.message, 'error'); }
}

async function toggleApprove(id, val) {
    try { await Api.put(`/admin/jobs/${id}/approve`, { is_approved: val }); showToast('Job status updated', 'success'); loadJobs(); }
    catch (err) { showToast(err.message, 'error'); }
}

async function deleteJob(id) {
    if (!(await confirmAction('Delete this job?'))) return;
    try { await Api.delete('/admin/jobs/' + id); showToast('Job deleted', 'success'); loadJobs(); }
    catch (err) { showToast(err.message, 'error'); }
}

async function loadApplications() {
    try {
        allApplications = await Api.get('/admin/applications');
        document.getElementById('applicationsBody').innerHTML = allApplications.length ? allApplications.map(a => `<tr>
            <td>
                <strong>${escapeHtml(a.student_name)}</strong>
                ${a.resume_path ? `<a href="${a.resume_path}" target="_blank" title="View Resume" style="margin-left:5px; text-decoration:none;">📄</a>` : ''}
            </td>
            <td>${escapeHtml(a.company_name)}</td><td>${escapeHtml(a.job_role)}</td>
            <td>${a.cgpa}</td><td>${a.department}</td>
            <td>${statusBadge(a.status)}</td>
            <td>${formatDate(a.applied_at)}</td>
        </tr>`).join('') : '<tr><td colspan="7" class="empty-state"><p>No applications</p></td></tr>';
    } catch (err) { showToast(err.message, 'error'); }
}

async function viewStudentApplications(studentId) {
    const s = allStudents.find(x => x.id === studentId);
    if (!s) return;
    try {
        document.getElementById('studentAppsBody').innerHTML = '<tr><td colspan="5" class="empty-state">Loading...</td></tr>';
        document.getElementById('studentAppsModal').style.display = 'flex';
        const apps = await Api.get(`/admin/students/${studentId}/applications`);
        document.getElementById('studentAppsBody').innerHTML = apps.length ? apps.map(a => `<tr>
            <td>${escapeHtml(a.company_name)}</td><td>${escapeHtml(a.job_role)}</td><td>₹${a.package_lpa} LPA</td>
            <td>${statusBadge(a.status)}</td><td>${formatDate(a.applied_at)}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="empty-state">No applications found for this student.</td></tr>';
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadReports() {
    try {
        const data = await Api.get('/admin/reports');
        document.getElementById('reportStats').innerHTML = `
            <div class="stat-card"><div class="stat-icon" style="background:rgba(16,185,129,0.15);color:var(--success);">💰</div><div class="stat-value">₹${data.packageStats.max_package || 0}</div><div class="stat-label">Highest Package (LPA)</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(59,130,246,0.15);color:var(--info);">📊</div><div class="stat-value">₹${parseFloat(data.packageStats.avg_package || 0).toFixed(1)}</div><div class="stat-label">Average Package (LPA)</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(245,158,11,0.15);color:var(--warning);">📉</div><div class="stat-value">₹${data.packageStats.min_package || 0}</div><div class="stat-label">Minimum Package (LPA)</div></div>
        `;
        document.getElementById('deptReport').innerHTML = `<div class="table-wrapper"><table class="data-table"><thead><tr><th>Dept</th><th>Total</th><th>Placed</th><th>Rate</th></tr></thead><tbody>${data.departmentStats.map(d =>
            `<tr><td>${d.department}</td><td>${d.total}</td><td>${d.placed}</td><td>${d.total ? Math.round((d.placed/d.total)*100) : 0}%</td></tr>`
        ).join('')}</tbody></table></div>`;
        document.getElementById('companyReport').innerHTML = `<div class="table-wrapper"><table class="data-table"><thead><tr><th>Company</th><th>Applications</th><th>Selections</th></tr></thead><tbody>${data.companyStats.map(c =>
            `<tr><td>${escapeHtml(c.company_name)}</td><td>${c.total_applications}</td><td>${c.selections}</td></tr>`
        ).join('')}</tbody></table></div>`;
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadNotifications() {
    try {
        const notifs = await Api.get('/notifications');
        document.getElementById('notificationsList').innerHTML = notifs.length ? notifs.map(n => `
            <div class="notification-item ${n.is_read ? '' : 'unread'}">
                <span class="notif-icon">${n.is_read ? '📩' : '🔔'}</span>
                <span class="notif-message">${escapeHtml(n.message)}</span>
                <span class="notif-time">${timeAgo(n.created_at)}</span>
            </div>
        `).join('') : '<div class="empty-state"><div class="empty-icon">🔕</div><h3>No notifications</h3></div>';
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadNotifCount() {
    try {
        const data = await Api.get('/notifications/unread-count');
        const badge = document.getElementById('notifCount');
        if (data.count > 0) { badge.textContent = data.count; badge.style.display = 'inline'; }
        else { badge.style.display = 'none'; }
    } catch {}
}

async function markAllRead() {
    try { await Api.put('/notifications/read-all', {}); showToast('All marked as read', 'success'); loadNotifications(); loadNotifCount(); }
    catch (err) { showToast(err.message, 'error'); }
}

function closeModal(id) { document.getElementById(id).style.display = 'none'; }

// ============ SUPPORT TICKET LOGIC ============

let currentSupportTickets = [];

async function loadTickets() {
    try {
        currentSupportTickets = await Api.get('/support/tickets/admin');
        const body = document.getElementById('ticketsBody');
        if (!currentSupportTickets.length) {
            body.innerHTML = '<tr><td colspan="6" class="empty-state"><p>No support tickets yet</p></td></tr>';
            return;
        }
        body.innerHTML = currentSupportTickets.map(t => `
            <tr>
                <td><strong>${escapeHtml(t.student_name)}</strong><br><small style="color:var(--text-muted)">${escapeHtml(t.student_email)}</small></td>
                <td>${escapeHtml(t.subject)}</td>
                <td><span class="badge badge-primary">${t.department}</span></td>
                <td><span class="badge ${t.status === 'open' ? 'badge-pending' : 'badge-selected'}">${t.status.toUpperCase()}</span></td>
                <td>${formatDate(t.created_at)}</td>
                <td>
                    ${t.status === 'open' 
                        ? `<button class="btn btn-primary btn-sm" onclick="openReplyModal(${t.id})">✉️ Reply</button>` 
                        : `<button class="btn btn-ghost btn-sm" onclick="openReplyModal(${t.id})">👀 View</button>`
                    }
                </td>
            </tr>
        `).join('');
    } catch (err) { showToast(err.message, 'error'); }
}

function openReplyModal(id) {
    const t = currentSupportTickets.find(x => x.id === id);
    if (!t) return;
    document.getElementById('rtId').value = t.id;
    document.getElementById('ticketMessage').textContent = t.message;
    document.getElementById('rtReply').value = t.admin_reply || '';
    
    // If already closed, hide the submit button or change text
    const submitBtn = document.querySelector('#replyTicketModal .btn-primary');
    if (t.status === 'closed') {
        submitBtn.style.display = 'none';
        document.getElementById('rtReply').disabled = true;
    } else {
        submitBtn.style.display = 'block';
        document.getElementById('rtReply').disabled = false;
    }

    document.getElementById('replyTicketModal').style.display = 'flex';
}

async function submitReply() {
    const id = document.getElementById('rtId').value;
    const reply = document.getElementById('rtReply').value.trim();
    if (!reply) return showToast('Please enter a response', 'warning');

    const btn = document.querySelector('#replyTicketModal .btn-primary');
    setButtonLoading(btn, true);
    try {
        await Api.put(`/support/tickets/${id}/reply`, { reply });
        showToast('Reply sent and ticket closed', 'success');
        closeModal('replyTicketModal');
        loadTickets();
    } catch (err) { showToast(err.message, 'error'); }
    finally { setButtonLoading(btn, false); }
}

// ============ EMAIL MONITORING LOGIC ============

async function loadEmailStats() {
    try {
        const [statsData, healthData] = await Promise.all([
            Api.get('/admin/email/stats'),
            Api.get('/admin/email/health')
        ]);

        const smtp = healthData.smtp || { healthy: false, configured: false };
        const sg = healthData.sendgrid || { healthy: false, configured: false };

        // Render Health grid
        document.getElementById('emailHealthGrid').innerHTML = `
            <div class="stat-card">
                <div class="stat-icon" style="background:${smtp.healthy ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)'}; color:${smtp.healthy ? 'var(--success)' : 'var(--danger)'};">📧</div>
                <div class="stat-value" style="font-size:1.2rem; margin-bottom:5px;">Nodemailer (SMTP)</div>
                <div class="stat-label">Status: <span class="badge ${smtp.healthy ? 'badge-success' : 'badge-danger'}">${smtp.healthy ? 'Healthy' : 'Failing'}</span></div>
                ${!smtp.configured ? '<div style="font-size:0.75rem; color:var(--text-muted); margin-top:5px;">Not configured</div>' : ''}
            </div>
            <div class="stat-card">
                <div class="stat-icon" style="background:${sg.healthy ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)'}; color:${sg.healthy ? 'var(--success)' : 'var(--danger)'};">☁️</div>
                <div class="stat-value" style="font-size:1.2rem; margin-bottom:5px;">SendGrid API</div>
                <div class="stat-label">Status: <span class="badge ${sg.healthy ? 'badge-success' : 'badge-danger'}">${sg.healthy ? 'Healthy' : 'Failing'}</span></div>
                ${!sg.configured ? '<div style="font-size:0.75rem; color:var(--text-muted); margin-top:5px;">Not configured</div>' : ''}
            </div>
            <div class="stat-card">
                <div class="stat-icon" style="background:rgba(108,99,255,0.15); color:var(--primary-light);">🔄</div>
                <div class="stat-value" style="font-size:1.2rem; margin-bottom:5px;">Failover Mode</div>
                <div class="stat-label">Primary: <span style="font-weight:bold;text-transform:uppercase;">${healthData.primary || 'SMTP'}</span></div>
                <div style="font-size:0.75rem; color:var(--text-muted); margin-top:5px;">Active configuration</div>
            </div>
        `;

        // Render Stats Table
        const statsList = statsData.stats || [];
        document.getElementById('emailProviderStatsBody').innerHTML = statsList.length ? statsList.map(s => `
            <tr>
                <td><strong>${s.provider.toUpperCase()}</strong></td>
                <td><span class="badge ${s.status === 'sent' ? 'badge-success' : 'badge-danger'}">${s.status.toUpperCase()}</span></td>
                <td>${s.count}</td>
            </tr>
        `).join('') : '<tr><td colspan="3" class="empty-state">No email logs yet</td></tr>';

        // Render Recent Table
        const recentList = statsData.recent || [];
        document.getElementById('recentEmailsBody').innerHTML = recentList.length ? recentList.map(r => `
            <tr>
                <td>
                    <strong>${escapeHtml(r.recipient)}</strong><br>
                    <small style="color:var(--text-muted)">${escapeHtml(r.subject.substring(0,30))}${r.subject.length > 30 ? '...' : ''}</small>
                </td>
                <td><span class="badge badge-primary">${(r.provider||'unknown').toUpperCase()}</span></td>
                <td>
                    <span class="badge ${r.status === 'sent' ? 'badge-success' : 'badge-danger'}">${r.status.toUpperCase()}</span>
                    ${r.error ? `<br><small style="color:var(--danger)">${escapeHtml(r.error.substring(0,30))}...</small>` : ''}
                </td>
                <td>${timeAgo(r.created_at)}</td>
            </tr>
        `).join('') : '<tr><td colspan="4" class="empty-state">No recent emails</td></tr>';

    } catch (err) {
        showToast('Failed to load email stats', 'error');
    }
}

function openTestEmailModal() {
    document.getElementById('testEmailForm').reset();
    document.getElementById('testEmailResult').style.display = 'none';
    document.getElementById('testEmailModal').style.display = 'flex';
}

async function submitTestEmail() {
    const to = document.getElementById('testEmailTo').value.trim();
    if (!to) return showToast('Recipient email is required', 'warning');

    const btn = document.querySelector('#testEmailModal .btn-primary');
    const resultDiv = document.getElementById('testEmailResult');
    
    setButtonLoading(btn, true);
    resultDiv.style.display = 'none';
    
    try {
        const res = await Api.post('/admin/email/test', { to });
        
        resultDiv.style.display = 'block';
        resultDiv.style.backgroundColor = res.success ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)';
        resultDiv.style.color = res.success ? 'var(--success)' : 'var(--danger)';
        resultDiv.innerHTML = `<strong>${res.success ? '✅ Success' : '❌ Failed'}</strong><br>${escapeHtml(res.message)}`;
        
        // Refresh stats
        loadEmailStats();
        
    } catch (err) { 
        showToast(err.message, 'error'); 
    } finally { 
        setButtonLoading(btn, false); 
    }
}
