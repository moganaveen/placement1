/**
 * Smart Assistant — Voice Command Module
 */

const VoiceAssistant = (() => {
    let recognition = null;
    let isListening = false;

    // Command mapping for both roles
    const COMMANDS = {
        // Shared / Navigation
        'dashboard': () => showPanel('dashboard'),
        'stats': () => showPanel('dashboard'),
        'profile': () => showPanel('profile'),
        'notifications': () => showPanel('notifications'),
        'alerts': () => showPanel('notifications'),
        'logout': () => Api.logout(),
        'sign out': () => Api.logout(),
        'scroll down': () => window.scrollBy({ top: 400, behavior: 'smooth' }),
        'scroll up': () => window.scrollBy({ top: -400, behavior: 'smooth' }),

        // Student Specific
        'jobs': () => showPanel('jobs'),
        'work': () => showPanel('jobs'),
        'applications': () => showPanel('applications'),
        'resume': () => showPanel('resume'),
        'support': () => showPanel('support'),
        'help': () => showPanel('support'),

        // Admin Specific
        'students': () => showPanel('students'),
        'companies': () => showPanel('companies'),
        'reports': () => showPanel('reports'),
        'analytics': () => showPanel('reports')
    };

    function init() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            console.warn('Speech Recognition not supported in this browser.');
            return;
        }

        recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.lang = 'en-US';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
            isListening = true;
            updateUI(true, 'Listening...');
        };

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript.toLowerCase();
            updateUI(true, `I heard: "${transcript}"`);
            processCommand(transcript);
        };

        recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            updateUI(false);
            if (event.error === 'not-allowed') {
                showToast('Microphone access denied.', 'error');
            }
        };

        recognition.onend = () => {
            isListening = false;
            setTimeout(() => { if (!isListening) updateUI(false); }, 2000);
        };
    }

    function processCommand(text) {
        let found = false;
        for (const [key, action] of Object.entries(COMMANDS)) {
            if (text.includes(key)) {
                action();
                found = true;
                showToast(`Executive command: ${key.toUpperCase()}`, 'success');
                break;
            }
        }
        if (!found) {
            showToast('Command not recognized. Try "Open Jobs" or "Profile".', 'warning');
        }
    }

    function updateUI(active, text = '') {
        const btn = document.getElementById('voiceMicBtn');
        const status = document.getElementById('voiceStatus');
        if (!btn || !status) return;

        if (active) {
            btn.classList.add('listening');
            status.textContent = text;
            status.classList.add('show');
        } else {
            btn.classList.remove('listening');
            status.classList.remove('show');
        }
    }

    function toggle() {
        if (!recognition) init();
        if (!recognition) return;

        if (isListening) {
            recognition.stop();
        } else {
            recognition.start();
        }
    }

    return { toggle };
})();

// Inject UI into the page
document.addEventListener('DOMContentLoaded', () => {
    // Only inject if not already there (protection for multi-load)
    if (document.getElementById('voiceAssistantContainer')) return;
    
    // Only inject in dashboards (check for sidebar)
    if (!document.getElementById('sidebar')) return;

    const container = document.createElement('div');
    container.id = 'voiceAssistantContainer';
    container.className = 'voice-assistant-container';
    container.innerHTML = `
        <div class="voice-status" id="voiceStatus">Listening...</div>
        <button class="mic-btn" id="voiceMicBtn" title="Smart Assistant (Voice Commands)">
            🎤
        </button>
    `;
    document.body.appendChild(container);

    document.getElementById('voiceMicBtn').addEventListener('click', () => {
        VoiceAssistant.toggle();
    });
});
