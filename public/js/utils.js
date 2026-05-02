/**
 * Utility functions — toasts, formatting, helpers
 */

// Toast notification system
function showToast(message, type = 'info') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
        <span class="toast-icon">${icons[type] || icons.info}</span>
        <span class="toast-message">${message}</span>
        <button class="toast-close" onclick="this.parentElement.remove()">✕</button>
    `;
    container.appendChild(toast);
    setTimeout(() => { if (toast.parentElement) toast.remove(); }, 4000);
}

// Format date
function formatDate(dateStr) {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Relative time
function timeAgo(dateStr) {
    const seconds = Math.floor((Date.now() - new Date(dateStr)) / 1000);
    const intervals = [
        [31536000, 'year'], [2592000, 'month'], [86400, 'day'],
        [3600, 'hour'], [60, 'minute'], [1, 'second']
    ];
    for (const [secs, label] of intervals) {
        const count = Math.floor(seconds / secs);
        if (count >= 1) return `${count} ${label}${count > 1 ? 's' : ''} ago`;
    }
    return 'just now';
}

// Status badge HTML
function statusBadge(status) {
    const labels = { pending: 'Pending', shortlisted: 'Shortlisted', selected: 'Selected', rejected: 'Rejected' };
    return `<span class="badge badge-${status}">${labels[status] || status}</span>`;
}

// Verified badge
function verifiedBadge(isVerified) {
    return isVerified
        ? '<span class="badge badge-verified">✓ Verified</span>'
        : '<span class="badge badge-unverified">✗ Unverified</span>';
}

// Approved badge
function approvedBadge(isApproved) {
    return isApproved
        ? '<span class="badge badge-approved">✓ Approved</span>'
        : '<span class="badge badge-pending">⏳ Pending</span>';
}

// Get initials from name
function getInitials(name) {
    if (!name) return '?';
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
}

// Escape HTML
function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// Debounce function
function debounce(fn, delay = 300) {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
}

// Confirm dialog
function confirmAction(message) {
    return new Promise(resolve => {
        if (confirm(message)) resolve(true);
        else resolve(false);
    });
}

// Show/hide loading on button
function setButtonLoading(btn, loading) {
    if (loading) {
        btn.dataset.originalText = btn.innerHTML;
        btn.innerHTML = '<span class="loading-spinner"></span>';
        btn.disabled = true;
    } else {
        btn.innerHTML = btn.dataset.originalText || btn.innerHTML;
        btn.disabled = false;
    }
}

// Check auth and redirect
function requireAuth(role) {
    if (!Api.isLoggedIn()) { window.location.href = '/login.html'; return false; }
    const user = Api.getUser();
    if (user && user.role !== role) {
        window.location.href = `/${user.role}/dashboard.html`;
        return false;
    }
    return true;
}

// ==========================================
// GHOST MODE (PWA Offline Support)
// ==========================================

// 1. Register Service Worker
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js')
            .then(reg => console.log('👻 Ghost Mode Service Worker registered:', reg.scope))
            .catch(err => console.log('Service Worker registration failed:', err));
    });
}

// 2. Global Event Listeners for network status
window.addEventListener('offline', () => {
    showToast('👻 Ghost Mode Activated: You are offline. Serving cached data.', 'warning');
    document.body.classList.add('ghost-mode-active');
});

window.addEventListener('online', () => {
    showToast('🌐 Back Online: Connection restored.', 'success');
    document.body.classList.remove('ghost-mode-active');
});
