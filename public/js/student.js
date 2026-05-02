/**
 * Student Dashboard Logic
 */
let studentProfile = null;

document.addEventListener('DOMContentLoaded', () => {
    if (!requireAuth('student')) return;
    loadProfile();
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
    const titles = { dashboard: 'Dashboard', profile: 'My Profile', resume: 'Resume', jobs: 'Eligible Jobs', applications: 'My Applications', notifications: 'Notifications' };
    document.getElementById('pageTitle').textContent = titles[name] || name;
    if (name === 'jobs') loadEligibleJobs();
    if (name === 'applications') loadApplications();
    if (name === 'notifications') loadNotifications();
    if (name === 'profile') fillProfileForm();
    if (name === 'resume') showResume();
    if (name === 'support') loadTickets();
    if (window.innerWidth <= 768) toggleSidebar();
}

async function loadProfile() {
    try {
        studentProfile = await Api.get('/students/profile');
        document.getElementById('userName').textContent = studentProfile.name;
        document.getElementById('userAvatar').textContent = getInitials(studentProfile.name);
        renderDashboard();
        loadAnnouncements(); // Fetch latest notices
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadAnnouncements() {
    try {
        const data = await Api.get('/announcements');
        const feed = document.getElementById('announcementFeed');
        if (!feed) return;
        
        if (!data.length) {
            feed.innerHTML = '<div class="empty-state">No active announcements</div>';
            return;
        }
        
        feed.innerHTML = data.map(a => `
            <div class="notification-item" style="border-left: 3px solid var(--primary); background: rgba(108,99,255,0.05); margin-bottom: 0.75rem;">
                <div style="font-weight: 700; color: var(--primary-light); margin-bottom: 0.25rem;">${escapeHtml(a.title)}</div>
                <div style="font-size: 0.85rem; line-height: 1.4; color: var(--text-main);">${escapeHtml(a.content)}</div>
                <div style="font-size: 0.7rem; color: var(--text-muted); margin-top: 0.5rem; text-align: right;">${timeAgo(a.created_at)}</div>
            </div>
        `).join('');
    } catch (err) { console.error('Failed to load announcements:', err); }
}

function calculateCompleteness(p) {
    const items = [
        { label: 'Name', done: !!p.name, weight: 10 },
        { label: 'Email', done: !!p.email, weight: 10 },
        { label: 'Department', done: !!p.department && p.department !== 'Other', weight: 10 },
        { label: 'CGPA', done: parseFloat(p.cgpa) > 0, weight: 15 },
        { label: 'Phone', done: !!p.phone, weight: 10 },
        { label: '10th Marks', done: parseFloat(p.marks_10th) > 0, weight: 10 },
        { label: '12th Marks', done: parseFloat(p.marks_12th) > 0, weight: 10 },
        { label: 'Resume', done: !!p.resume_path, weight: 25 }
    ];

    const total = items.reduce((acc, item) => acc + (item.done ? item.weight : 0), 0);
    return { percentage: total, items };
}

function renderDashboard() {
    const p = studentProfile;
    document.getElementById('dashProfile').innerHTML = `
        <div class="profile-avatar">${getInitials(p.name)}</div>
        <div class="profile-info">
            <h2>${escapeHtml(p.name)}</h2>
            <p>${escapeHtml(p.email)}</p>
            <div class="profile-meta">
                <span>🎓 ${p.department}</span>
                <span>📊 CGPA: ${p.cgpa}</span>
                <span>📱 ${p.phone || 'No phone'}</span>
                <span>${p.is_placed ? '✅ Placed' : '🔍 Seeking placement'}</span>
            </div>
        </div>
    `;

    // Render Completeness
    const comp = calculateCompleteness(p);
    const missing = comp.items.filter(i => !i.done).map(i => `<span class="tip-item">❌ Missing ${i.label}</span>`).join('');
    const completed = comp.items.filter(i => i.done).map(i => `<span class="tip-item done">✓ ${i.label}</span>`).join('');

    document.getElementById('completenessContainer').innerHTML = `
        <div class="completeness-container animate-fade-in-up">
            <div class="completeness-header">
                <div class="completeness-title">Profile Completeness</div>
                <div class="completeness-percentage">${comp.percentage}%</div>
            </div>
            <div class="progress-track">
                <div class="progress-fill" style="width: ${comp.percentage}%"></div>
            </div>
            <div class="completeness-tips">
                ${comp.percentage < 100 ? `<p style="width:100%; font-size:0.8rem; margin-bottom:0.5rem; color:var(--text-muted);">Complete your profile to increase your visibility to companies:</p>` : ''}
                ${missing}
                ${completed}
            </div>
        </div>
    `;

    document.getElementById('dashStats').innerHTML = `
        <div class="stat-card"><div class="stat-icon" style="background:rgba(108,99,255,0.15);color:var(--primary-light);">📊</div><div class="stat-value">${p.cgpa}</div><div class="stat-label">CGPA</div></div>
        <div class="stat-card"><div class="stat-icon" style="background:rgba(0,210,255,0.15);color:var(--accent);">📝</div><div class="stat-value">${p.marks_10th}%</div><div class="stat-label">10th Marks</div></div>
        <div class="stat-card"><div class="stat-icon" style="background:rgba(16,185,129,0.15);color:var(--success);">📝</div><div class="stat-value">${p.marks_12th}%</div><div class="stat-label">12th Marks</div></div>
        <div class="stat-card"><div class="stat-icon" style="background:rgba(245,158,11,0.15);color:var(--warning);">📄</div><div class="stat-value">${p.resume_path ? '✓' : '✗'}</div><div class="stat-label">Resume ${p.resume_path ? 'Uploaded' : 'Missing'}</div></div>
    `;
    renderStatsChart();
}



async function renderStatsChart() {
    try {
        const stats = await Api.get('/students/stats');
        const total = Object.values(stats).reduce((a, b) => a + b, 0);
        
        const wrapper = document.getElementById('chartWrapper');
        if (total === 0) {
            wrapper.style.display = 'none';
            return;
        }
        
        wrapper.style.display = 'block';
        const ctx = document.getElementById('placementChart').getContext('2d');
        
        // Destroy existing chart if it exists to prevent memory leaks/glitches
        if (window.myPlacementChart) window.myPlacementChart.destroy();

        window.myPlacementChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Pending', 'Shortlisted', 'Selected', 'Rejected'],
                datasets: [{
                    data: [stats.pending, stats.shortlisted, stats.selected, stats.rejected],
                    backgroundColor: [
                        '#F59E0B', // warning
                        '#3B82F6', // info
                        '#10B981', // success
                        '#EF4444'  // danger
                    ],
                    borderWidth: 0,
                    hoverOffset: 10
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'right',
                        labels: {
                            usePointStyle: true,
                            padding: 20,
                            font: { family: "'Inter', sans-serif", size: 12 }
                        }
                    },
                    tooltip: {
                        backgroundColor: '#1A1A2E',
                        padding: 12,
                        titleFont: { size: 14 },
                        bodyFont: { size: 13 },
                        cornerRadius: 8,
                        displayColors: true
                    }
                },
                cutout: '70%'
            }
        });
    } catch (err) {
        console.error('Failed to load chart stats:', err);
    }
}


function fillProfileForm() {
    if (!studentProfile) return;
    document.getElementById('pName').value = studentProfile.name;
    document.getElementById('pDept').value = studentProfile.department;
    document.getElementById('pCgpa').value = studentProfile.cgpa;
    document.getElementById('pPhone').value = studentProfile.phone || '';
    document.getElementById('p10th').value = studentProfile.marks_10th;
    document.getElementById('p12th').value = studentProfile.marks_12th;

    const form = document.getElementById('profileForm');
    form.onsubmit = async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        setButtonLoading(btn, true);
        try {
            await Api.put('/students/profile', {
                name: document.getElementById('pName').value.trim(),
                department: document.getElementById('pDept').value,
                cgpa: parseFloat(document.getElementById('pCgpa').value),
                marks_10th: parseFloat(document.getElementById('p10th').value),
                marks_12th: parseFloat(document.getElementById('p12th').value),
                phone: document.getElementById('pPhone').value.trim()
            });
            showToast('Profile updated!', 'success');
            loadProfile();
        } catch (err) { showToast(err.message, 'error'); }
        finally { setButtonLoading(btn, false); }
    };
}

function showResume() {
    const el = document.getElementById('currentResume');
    if (studentProfile && studentProfile.resume_path) {
        el.innerHTML = `<div class="card" style="display:flex;align-items:center;gap:12px;padding:1rem;">
            <span style="font-size:2rem;">📄</span>
            <div><strong>Current Resume</strong><br><a href="${studentProfile.resume_path}" target="_blank" style="font-size:0.85rem;">View / Download →</a></div>
        </div>`;
    } else {
        el.innerHTML = '<p style="color:var(--text-muted);font-size:0.9rem;">No resume uploaded yet.</p>';
    }

    const form = document.getElementById('resumeForm');
    form.onsubmit = async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        const file = document.getElementById('resumeFile').files[0];
        if (!file) return showToast('Select a file', 'warning');

        const formData = new FormData();
        formData.append('resume', file);

        setButtonLoading(btn, true);
        try {
            await Api.post('/students/resume', formData);
            showToast('Resume uploaded!', 'success');
            loadProfile();
            showResume();
        } catch (err) { showToast(err.message, 'error'); }
        finally { setButtonLoading(btn, false); }
    };
}

async function loadEligibleJobs() {
    try {
        const jobs = await Api.get('/students/eligible-jobs');
        const grid = document.getElementById('jobsGrid');
        if (!jobs.length) {
            grid.innerHTML = '<div class="empty-state"><div class="empty-icon">💼</div><h3>No eligible jobs right now</h3><p>Check back later for new opportunities matching your profile.</p></div>';
            return;
        }
        grid.innerHTML = jobs.map(j => {
            const skills = j.skills_required ? j.skills_required.split(',').map(s => `<span class="skill-tag">${s.trim()}</span>`).join('') : '';
            return `<div class="job-card">
                <div class="job-header">
                    <div><div class="job-company">${escapeHtml(j.company_name)}</div><div class="job-title">${escapeHtml(j.role)}</div></div>
                    <div class="job-package">₹${j.package_lpa} LPA</div>
                </div>
                <p style="color:var(--text-secondary);font-size:0.85rem;margin-bottom:0.75rem;">${escapeHtml(j.description || '')}</p>
                <div class="job-meta">
                    <span>📊 Min CGPA: ${j.cgpa_requirement}</span>
                    <span>🏢 ${j.department || 'All Depts'}</span>
                    <span>👥 ${j.vacancies} openings</span>
                    <span>📅 Deadline: ${formatDate(j.last_date)}</span>
                </div>
                ${skills ? `<div class="job-skills">${skills}</div>` : ''}
                <div class="job-actions">
                    ${j.already_applied > 0
                        ? '<button class="btn btn-ghost btn-sm" disabled>✓ Already Applied</button>'
                        : `<button class="btn btn-primary btn-sm" onclick="applyJob(${j.id})">Apply Now →</button>`
                    }
                </div>
            </div>`;
        }).join('');
    } catch (err) { showToast(err.message, 'error'); }
}

async function applyJob(jobId) {
    try {
        await Api.post(`/students/apply/${jobId}`, {});
        showToast('Application submitted!', 'success');
        loadEligibleJobs();
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadApplications() {
    try {
        const apps = await Api.get('/students/applications');
        document.getElementById('appsBody').innerHTML = apps.length ? apps.map(a => `<tr>
            <td><strong>${escapeHtml(a.company_name)}</strong></td>
            <td>${escapeHtml(a.job_role)}</td>
            <td>₹${a.package_lpa} LPA</td>
            <td>
                ${statusBadge(a.status)}
                ${a.status === 'rejected' && a.rejection_reason ? `<div style="font-size:0.75rem;color:var(--danger);margin-top:4px;">Reason: ${escapeHtml(a.rejection_reason)}</div>` : ''}
            </td>
            <td>${formatDate(a.applied_at)}</td>
            <td style="font-size:0.85rem;font-weight:600;color:var(--primary);">${a.interview_date ? '📅 ' + escapeHtml(a.interview_date) : '—'}</td>
        </tr>`).join('') : '<tr><td colspan="6" class="empty-state"><p>No applications yet. Browse eligible jobs to apply!</p></td></tr>';
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadNotifications() {
    try {
        const notifs = await Api.get('/notifications');
        document.getElementById('notifList').innerHTML = notifs.length ? notifs.map(n => `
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
        else badge.style.display = 'none';
    } catch {}
}

async function markAllRead() {
    try { await Api.put('/notifications/read-all', {}); showToast('All marked as read', 'success'); loadNotifications(); loadNotifCount(); }
    catch (err) { showToast(err.message, 'error'); }
}

// ============ SUPPORT TICKET LOGIC ============

async function loadTickets() {
    try {
        const tickets = await Api.get('/support/tickets/student');
        const list = document.getElementById('ticketsList');
        if (!tickets.length) {
            list.innerHTML = '<div class="empty-state"><p>No support tickets yet. Submit one if you need help!</p></div>';
            return;
        }
        list.innerHTML = tickets.map(t => `
            <div class="notification-item ${t.status === 'open' ? 'unread' : ''}" style="display:block;">
                <div style="display:flex; justify-content:space-between; margin-bottom:0.5rem;">
                    <strong style="color:var(--primary-light);">${escapeHtml(t.subject)}</strong>
                    <span class="badge ${t.status === 'open' ? 'badge-pending' : 'badge-selected'}">${t.status.toUpperCase()}</span>
                </div>
                <div style="font-size:0.9rem; margin-bottom:0.5rem;">${escapeHtml(t.message)}</div>
                ${t.admin_reply ? `
                    <div style="background: rgba(108,99,255,0.1); padding:0.75rem; border-radius:8px; border-left:3px solid var(--primary); margin-top:0.5rem;">
                        <div style="font-size:0.75rem; font-weight:700; text-transform:uppercase; margin-bottom:0.25rem; color:var(--primary-light);">Admin Response:</div>
                        <div style="font-size:0.85rem; color:var(--text-main);">${escapeHtml(t.admin_reply)}</div>
                    </div>
                ` : ''}
                <div style="font-size:0.75rem; color:var(--text-muted); margin-top:0.5rem;">Submitted ${timeAgo(t.created_at)}</div>
            </div>
        `).join('');

        // Setup the form listener once
        const form = document.getElementById('ticketForm');
        form.onsubmit = async (e) => {
            e.preventDefault();
            const btn = form.querySelector('button[type="submit"]');
            setButtonLoading(btn, true);
            try {
                await Api.post('/support/tickets', {
                    subject: document.getElementById('tSubject').value.trim(),
                    message: document.getElementById('tMessage').value.trim()
                });
                showToast('Ticket submitted successfully!', 'success');
                form.reset();
                loadTickets();
            } catch (err) { showToast(err.message, 'error'); }
            finally { setButtonLoading(btn, false); }
        };
    } catch (err) { showToast(err.message, 'error'); }
}

