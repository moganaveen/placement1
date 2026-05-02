/**
 * Company Dashboard Logic
 */
let companyProfile = null, companyJobs = [];
let currentApplicants = [];

document.addEventListener('DOMContentLoaded', () => {
    if (!requireAuth('company')) return;
    loadCompanyProfile();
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
    const titles = { dashboard: 'Dashboard', profile: 'Company Profile', postjob: 'Post a Job', jobs: 'Posted Jobs', applicants: 'All Applicants', notifications: 'Notifications' };
    document.getElementById('pageTitle').textContent = titles[name] || name;
    if (name === 'profile') fillCompanyForm();
    if (name === 'jobs') loadPostedJobs();
    if (name === 'applicants') loadAllApplications();
    if (name === 'notifications') loadNotifications();
    if (window.innerWidth <= 768) toggleSidebar();
}

async function loadCompanyProfile() {
    try {
        companyProfile = await Api.get('/companies/profile');
        document.getElementById('userName').textContent = companyProfile.company_name;
        document.getElementById('userAvatar').textContent = getInitials(companyProfile.company_name);
        renderCompanyDashboard();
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

async function renderCompanyDashboard() {
    const c = companyProfile;
    document.getElementById('companyHeader').innerHTML = `
        <div class="profile-avatar">${getInitials(c.company_name)}</div>
        <div class="profile-info">
            <h2>${escapeHtml(c.company_name)}</h2>
            <p>${escapeHtml(c.email)}</p>
            <div class="profile-meta">
                ${c.website ? `<span>🌐 <a href="${c.website}" target="_blank">${c.website}</a></span>` : ''}
                <span>${c.is_verified ? '✅ Verified' : '⏳ Pending Verification'}</span>
            </div>
        </div>
    `;
    try {
        companyJobs = await Api.get('/companies/jobs');
        const approved = companyJobs.filter(j => j.is_approved).length;
        const pending = companyJobs.filter(j => !j.is_approved).length;
        document.getElementById('companyStats').innerHTML = `
            <div class="stat-card"><div class="stat-icon" style="background:rgba(108,99,255,0.15);color:var(--primary-light);">💼</div><div class="stat-value">${companyJobs.length}</div><div class="stat-label">Total Jobs Posted</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(16,185,129,0.15);color:var(--success);">✅</div><div class="stat-value">${approved}</div><div class="stat-label">Approved Jobs</div></div>
            <div class="stat-card"><div class="stat-icon" style="background:rgba(245,158,11,0.15);color:var(--warning);">⏳</div><div class="stat-value">${pending}</div><div class="stat-label">Pending Approval</div></div>
        `;
        renderJobsList(companyJobs, 'dashJobs');
    } catch (err) { showToast(err.message, 'error'); }
}

function renderJobsList(jobs, containerId) {
    const el = document.getElementById(containerId);
    if (!jobs.length) {
        el.innerHTML = '<div class="empty-state"><div class="empty-icon">💼</div><h3>No jobs posted yet</h3><p>Post your first job to start recruiting!</p></div>';
        return;
    }
    el.innerHTML = `<div class="jobs-grid">${jobs.map(j => `<div class="job-card">
        <div class="job-header">
            <div><div class="job-title">${escapeHtml(j.role)}</div></div>
            <div class="job-package">₹${j.package_lpa} LPA</div>
        </div>
        <div class="job-meta">
            <span>📊 Min CGPA: ${j.cgpa_requirement}</span>
            <span>🏢 ${j.department || 'All'}</span>
            <span>👥 ${j.vacancies} vacancies</span>
            <span>📅 ${formatDate(j.last_date)}</span>
        </div>
        <div style="margin-bottom:0.75rem;">${approvedBadge(j.is_approved)}</div>
        <div class="job-actions">
            <button class="btn btn-primary btn-sm" onclick="viewApplicants(${j.id}, '${escapeHtml(j.role)}')">👥 View Applicants</button>
        </div>
    </div>`).join('')}</div>`;
}

function fillCompanyForm() {
    if (!companyProfile) return;
    document.getElementById('cpName').value = companyProfile.company_name;
    document.getElementById('cpWebsite').value = companyProfile.website || '';
    document.getElementById('cpDesc').value = companyProfile.description || '';

    document.getElementById('compProfileForm').onsubmit = async (e) => {
        e.preventDefault();
        const btn = e.target.querySelector('button[type="submit"]');
        setButtonLoading(btn, true);
        try {
            await Api.put('/companies/profile', {
                company_name: document.getElementById('cpName').value.trim(),
                website: document.getElementById('cpWebsite').value.trim(),
                description: document.getElementById('cpDesc').value.trim()
            });
            showToast('Profile updated!', 'success');
            loadCompanyProfile();
        } catch (err) { showToast(err.message, 'error'); }
        finally { setButtonLoading(btn, false); }
    };
}

// Post Job form
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('postJobForm');
    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = form.querySelector('button[type="submit"]');
            setButtonLoading(btn, true);
            try {
                await Api.post('/companies/jobs', {
                    role: document.getElementById('jRole').value.trim(),
                    description: document.getElementById('jDesc').value.trim(),
                    package_lpa: parseFloat(document.getElementById('jPackage').value) || 0,
                    cgpa_requirement: parseFloat(document.getElementById('jCgpa').value) || 0,
                    department: document.getElementById('jDept').value.trim(),
                    skills_required: document.getElementById('jSkills').value.trim(),
                    vacancies: parseInt(document.getElementById('jVacancies').value) || 1,
                    last_date: document.getElementById('jLastDate').value || null
                });
                showToast('Job posted! Pending admin approval.', 'success');
                form.reset();
                renderCompanyDashboard();
            } catch (err) { showToast(err.message, 'error'); }
            finally { setButtonLoading(btn, false); }
        });
    }
});

async function loadPostedJobs() {
    try {
        companyJobs = await Api.get('/companies/jobs');
        renderJobsList(companyJobs, 'postedJobs');
    } catch (err) { showToast(err.message, 'error'); }
}

async function loadAllApplications() {
    const tbody = document.getElementById('allApplicantsList');
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:2rem;">Loading...</td></tr>';
    try {
        const apps = await Api.get('/companies/applications');
        currentApplicants = apps;
        tbody.innerHTML = apps.length ? apps.map(a => `<tr>
            <td><a href="#" onclick="event.preventDefault(); viewStudentProfile(${a.application_id})" style="color:var(--primary);font-weight:600;text-decoration:none;">${escapeHtml(a.name)}</a><br><span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(a.email)}</span></td>
            <td><strong>${escapeHtml(a.job_role)}</strong></td>
            <td>${a.department}<br><small>CGPA: ${a.cgpa}</small></td>
            <td>${a.resume_path ? `<a href="${a.resume_path}" target="_blank" class="btn btn-ghost btn-sm">📄 View</a>` : '—'}</td>
            <td>${statusBadge(a.status)}${a.interview_date ? `<br><small>📅 ${a.interview_date}</small>` : ''}</td>
            <td>
                <select class="form-control" style="width:auto;padding:6px 10px;font-size:0.8rem;" onchange="updateAppStatus(${a.application_id}, this.value)">
                    <option value="pending" ${a.status==='pending'?'selected':''}>Pending</option>
                    <option value="shortlisted" ${a.status==='shortlisted'?'selected':''}>Shortlist</option>
                    <option value="selected" ${a.status==='selected'?'selected':''}>Select</option>
                    <option value="rejected" ${a.status==='rejected'?'selected':''}>Reject</option>
                </select>
            </td>
        </tr>`).join('') : '<tr><td colspan="6" class="empty-state"><p>No applicants across your jobs yet.</p></td></tr>';
    } catch (err) { 
        showToast(err.message, 'error'); 
        tbody.innerHTML = '<tr><td colspan="6">Error loading</td></tr>'; 
    }
}

async function viewApplicants(jobId, jobRole) {
    document.getElementById('applicantsTitle').textContent = `Applicants — ${jobRole}`;
    document.getElementById('applicantsModal').style.display = 'flex';
    const tbody = document.getElementById('applicantsBody');
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:2rem;">Loading...</td></tr>';
    try {
        const apps = await Api.get(`/companies/jobs/${jobId}/applicants`);
        currentApplicants = apps;
        tbody.innerHTML = apps.length ? apps.map(a => `<tr>
            <td><a href="#" onclick="event.preventDefault(); viewStudentProfile(${a.application_id})" style="color:var(--primary);font-weight:600;text-decoration:none;">${escapeHtml(a.name)}</a><br><span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(a.email)}</span></td>
            <td>${a.department}</td><td>${a.cgpa}</td>
            <td>${a.resume_path ? `<a href="${a.resume_path}" target="_blank" class="btn btn-ghost btn-sm">📄 View</a>` : '—'}</td>
            <td>${statusBadge(a.status)}${a.interview_date ? `<br><small>📅 ${a.interview_date}</small>` : ''}</td>
            <td>
                <select class="form-control" style="width:auto;padding:6px 10px;font-size:0.8rem;" onchange="updateAppStatus(${a.application_id}, this.value)">
                    <option value="pending" ${a.status==='pending'?'selected':''}>Pending</option>
                    <option value="shortlisted" ${a.status==='shortlisted'?'selected':''}>Shortlist</option>
                    <option value="selected" ${a.status==='selected'?'selected':''}>Select</option>
                    <option value="rejected" ${a.status==='rejected'?'selected':''}>Reject</option>
                </select>
            </td>
        </tr>`).join('') : '<tr><td colspan="6" class="empty-state"><p>No applicants yet</p></td></tr>';
    } catch (err) { showToast(err.message, 'error'); tbody.innerHTML = '<tr><td colspan="6">Error loading</td></tr>'; }
}

async function updateAppStatus(appId, status) {
    let rejection_reason = null;
    let interview_date = null;

    if (status === 'shortlisted' || status === 'selected') {
        interview_date = prompt(`Enter Interview Date & Time for this candidate (e.g. 15th April, 10:00 AM):`, "");
        if (interview_date === null) {
            alert('Status update cancelled.');
            location.reload(); // Reset the select dropdown
            return;
        }
    }

    if (status === 'rejected') {
        rejection_reason = prompt('Please provide a reason for rejection (optional):');
        if (rejection_reason === null) {
            location.reload(); 
            return;
        }
    }

    try {
        await Api.put(`/companies/applications/${appId}/status`, { status, rejection_reason, interview_date });
        showToast(`Status updated to ${status}`, 'success');
        
        // Update local status in currentApplicants and the UI if modal is open
        const app = currentApplicants.find(a => a.application_id === appId);
        if (app) {
            app.status = status;
            app.rejection_reason = rejection_reason;
        }
        
        // If Student Profile modal is open, refresh it
        const spModal = document.getElementById('studentProfileModal');
        if (spModal.style.display !== 'none' && spModal.getAttribute('data-appid') == appId) {
            viewStudentProfile(appId);
        }
    } catch (err) { showToast(err.message, 'error'); }
}

function viewStudentProfile(appId) {
    const a = currentApplicants.find(app => app.application_id === appId);
    if (!a) return;
    
    document.getElementById('studentProfileModal').setAttribute('data-appid', appId);
    document.getElementById('spTitle').textContent = `Profile: ${a.name}`;
    document.getElementById('spBody').innerHTML = `
        <div style="display: flex; gap: 1rem; align-items: flex-start; margin-bottom: 1.5rem;">
            <div style="width: 80px; height: 80px; background: var(--primary-light); color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 2.5rem; font-weight: bold;">
                ${getInitials(a.name)}
            </div>
            <div>
                <h2 style="margin: 0 0 0.25rem 0; font-size: 1.5rem; color: var(--text-dark);">${escapeHtml(a.name)}</h2>
                <p style="margin: 0.15rem 0; color: var(--text-muted);">📧 <a href="mailto:${escapeHtml(a.email)}" style="color:var(--primary);text-decoration:none;">${escapeHtml(a.email)}</a></p>
                <p style="margin: 0.15rem 0; color: var(--text-muted);">📱 ${escapeHtml(a.phone || 'N/A')}</p>
            </div>
        </div>
        
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.5rem;">
            <div class="card" style="padding: 1.25rem; margin: 0; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
                <h4 style="margin-top: 0; margin-bottom: 1rem; color: var(--primary); border-bottom: 1px solid var(--border-color); padding-bottom: 0.5rem;">Academic Details</h4>
                <div style="display: grid; gap: 0.5rem; font-size: 0.95rem;">
                    <div><span style="color:var(--text-muted);">Department:</span> <strong>${escapeHtml(a.department || 'N/A')}</strong></div>
                    <div><span style="color:var(--text-muted);">Current CGPA:</span> <strong>${a.cgpa || 'N/A'}</strong></div>
                    <div><span style="color:var(--text-muted);">10th Marks:</span> <strong>${a.marks_10th ? a.marks_10th + '%' : 'N/A'}</strong></div>
                    <div><span style="color:var(--text-muted);">12th Marks:</span> <strong>${a.marks_12th ? a.marks_12th + '%' : 'N/A'}</strong></div>
                </div>
            </div>
            <div class="card" style="padding: 1.25rem; margin: 0; box-shadow: 0 2px 4px rgba(0,0,0,0.05);">
                <h4 style="margin-top: 0; margin-bottom: 1rem; color: var(--primary); border-bottom: 1px solid var(--border-color); padding-bottom: 0.5rem;">Application Info</h4>
                <div style="display: grid; gap: 0.75rem; font-size: 0.95rem;">
                    <div><span style="color:var(--text-muted);">Applied On:</span> <strong>${formatDate(a.applied_at)}</strong></div>
                    <div><span style="color:var(--text-muted);">Status:</span> ${statusBadge(a.status)}</div>
                    ${a.interview_date ? `<div><span style="color:var(--text-muted);">Interview:</span> <strong>📅 ${a.interview_date}</strong></div>` : ''}
                    <div>
                        <span style="color:var(--text-muted); display: block; margin-bottom: 0.25rem;">Resume:</span>
                        ${a.resume_path 
                            ? `<a href="${a.resume_path}" target="_blank" class="btn btn-primary btn-sm" style="display:inline-flex; align-items:center; gap:0.5rem; text-decoration:none;"><span>📄</span> View / Download</a>` 
                            : '<span style="color:var(--warning);">Not uploaded</span>'}
                    </div>
                </div>
            </div>
        </div>
        
        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px solid var(--border-color); padding-top: 1rem;">
            <div style="display:flex; align-items:center; gap: 0.5rem;">
                <label style="font-size:0.9rem; font-weight:600;">Update Status:</label>
                <select class="form-control" style="width:auto; padding:6px 10px; font-size:0.85rem;" onchange="updateProfileStatus(${a.application_id}, this.value)">
                    <option value="pending" ${a.status==='pending'?'selected':''}>Pending</option>
                    <option value="shortlisted" ${a.status==='shortlisted'?'selected':''}>Shortlisted</option>
                    <option value="selected" ${a.status==='selected'?'selected':''}>Selected</option>
                    <option value="rejected" ${a.status==='rejected'?'selected':''}>Rejected</option>
                </select>
            </div>
            <button class="btn btn-ghost" onclick="closeModal('studentProfileModal')">Close Window</button>
        </div>
    `;
    document.getElementById('studentProfileModal').style.display = 'flex';
}

async function updateProfileStatus(appId, status) {
    await updateAppStatus(appId, status);
    // Refresh the corresponding lists if needed depending on which panel is active
    const activePanel = document.querySelector('.panel.active').id;
    if (activePanel === 'panel-applicants') {
        loadAllApplications();
    } else {
        // Find which job we were viewing, since we are inside a modal, just close and re-open modal or re-fetch current job.
        // Or simple: the main "Applicants" modal doesn't easily know its job ID unless we save it.
        // Since we bind the status to table manually via current Applicants array earlier, it's mostly fine.
    }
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

function closeModal(id) { document.getElementById(id).style.display = 'none'; }
