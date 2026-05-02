/**
 * Auth page logic — handles login and register forms
 */
document.addEventListener('DOMContentLoaded', () => {
    // If already logged in, redirect to dashboard
    if (Api.isLoggedIn()) {
        const user = Api.getUser();
        if (user) {
            window.location.href = `/${user.role}/dashboard.html`;
            return;
        }
    }
});

// ============ LOGIN ============
function initLoginPage() {
    const form = document.getElementById('loginForm');
    const roleTabs = document.querySelectorAll('.role-tab');
    let selectedRole = 'student';

    roleTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            roleTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            selectedRole = tab.dataset.role;
        });
    });

    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = form.querySelector('button[type="submit"]');
            setButtonLoading(btn, true);

            try {
                const email = form.querySelector('#email').value.trim();
                const password = form.querySelector('#password').value;

                const data = await Api.post('/auth/login', { email, password, role: selectedRole });
                Api.setToken(data.token);
                Api.setUser(data.user);
                showToast('Login successful! Redirecting...', 'success');

                setTimeout(() => {
                    window.location.href = `/${selectedRole}/dashboard.html`;
                }, 500);
            } catch (err) {
                showToast(err.message, 'error');
            } finally {
                setButtonLoading(btn, false);
            }
        });
    }
}

// ============ REGISTER ============
function initRegisterPage() {
    const roleTabs = document.querySelectorAll('.role-tab');
    const studentForm = document.getElementById('studentRegForm');
    const companyForm = document.getElementById('companyRegForm');
    let selectedRole = 'student';

    function toggleForms() {
        if (studentForm) studentForm.style.display = selectedRole === 'student' ? 'block' : 'none';
        if (companyForm) companyForm.style.display = selectedRole === 'company' ? 'block' : 'none';
    }

    roleTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            roleTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            selectedRole = tab.dataset.role;
            toggleForms();
        });
    });

    toggleForms();

    // Student registration
    if (studentForm) {
        studentForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = studentForm.querySelector('button[type="submit"]');
            setButtonLoading(btn, true);
            try {
                const body = {
                    name: studentForm.querySelector('#sName').value.trim(),
                    email: studentForm.querySelector('#sEmail').value.trim(),
                    password: studentForm.querySelector('#sPassword').value,
                    department: studentForm.querySelector('#sDept').value,
                    cgpa: parseFloat(studentForm.querySelector('#sCgpa').value) || 0,
                    marks_10th: parseFloat(studentForm.querySelector('#s10th').value) || 0,
                    marks_12th: parseFloat(studentForm.querySelector('#s12th').value) || 0,
                    phone: studentForm.querySelector('#sPhone').value.trim()
                };
                const data = await Api.post('/auth/register/student', body);
                
                // Trigger OTP Modal Flow
                if (!data.token && data.email) {
                    document.getElementById('otpEmailSpan').innerText = data.email;
                    document.getElementById('pendingEmail').value = data.email;
                    document.getElementById('otpModal').style.display = 'flex';
                    showToast(data.message, 'info');
                } else {
                    // Fallback
                    Api.setToken(data.token);
                    Api.setUser(data.user);
                    showToast('Registration successful!', 'success');
                    setTimeout(() => { window.location.href = '/student/dashboard.html'; }, 500);
                }
            } catch (err) {
                showToast(err.message, 'error');
            } finally {
                setButtonLoading(btn, false);
            }
        });
    }

    // Company registration
    if (companyForm) {
        companyForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = companyForm.querySelector('button[type="submit"]');
            setButtonLoading(btn, true);
            try {
                const body = {
                    company_name: companyForm.querySelector('#cName').value.trim(),
                    email: companyForm.querySelector('#cEmail').value.trim(),
                    password: companyForm.querySelector('#cPassword').value,
                    website: companyForm.querySelector('#cWebsite').value.trim(),
                    description: companyForm.querySelector('#cDesc').value.trim()
                };
                const data = await Api.post('/auth/register/company', body);
                
                if (data.email) {
                    document.getElementById('otpEmailSpan').innerText = data.email;
                    document.getElementById('pendingEmail').value = data.email;
                    document.getElementById('otpModal').style.display = 'flex';
                    showToast(data.message, 'info');
                }
            } catch (err) {
                showToast(err.message, 'error');
            } finally {
                setButtonLoading(btn, false);
            }
        });
    }

    // OTP Verification Submit Handler
    const otpForm = document.getElementById('otpForm');
    if (otpForm) {
        otpForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = otpForm.querySelector('button[type="submit"]');
            setButtonLoading(btn, true);
            try {
                const body = {
                    email: document.getElementById('pendingEmail').value,
                    otp: document.getElementById('otpCode').value
                };
                
                const data = await Api.post('/auth/verify-otp', body);
                showToast(data.message, 'success');
                
                // Hide modal
                document.getElementById('otpModal').style.display = 'none';

                if (data.token) {
                    Api.setToken(data.token);
                    Api.setUser(data.user);
                    setTimeout(() => { window.location.href = `/${data.user.role}/dashboard.html`; }, 1000);
                } else {
                    // Company path (no token immediately)
                    setTimeout(() => { window.location.href = '/login.html'; }, 2000);
                }
            } catch (err) {
                showToast(err.message, 'error');
            } finally {
                setButtonLoading(btn, false);
            }
        });
    }
}
