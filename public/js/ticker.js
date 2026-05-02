/**
 * Breaking News Ticker — professional news channel style slider
 * Shows headlines 1 or 2 at a time with a vertical flip/slide effect.
 */

document.addEventListener('DOMContentLoaded', () => {
    initNewsTicker();
});

async function initNewsTicker() {
    // 1. Create News Ticker Container
    const tickerContainer = document.createElement('div');
    tickerContainer.className = 'live-ticker-container';
    tickerContainer.innerHTML = `
        <div class="ticker-label">BREAKING NOW</div>
        <div class="ticker-wrapper">
            <div class="ticker-content" id="tickerContent">
                <div class="ticker-slide">Initialising PlaceMe News Network...</div>
            </div>
        </div>
    `;
    
    document.body.prepend(tickerContainer);

    // 2. Fetch and Start Rotation
    let events = await fetchTickerEvents();
    if (events.length === 0) events = ["Welcome to PlaceMe Portal! Stay tuned for live updates."];

    const content = document.getElementById('tickerContent');
    let currentIndex = 0;

    function renderSlide(index) {
        if (!events.length) return;
        
        // Show 2 items if available, otherwise just 1
        const item1 = events[index % events.length];
        const item2 = events[(index + 1) % events.length];
        
        content.innerHTML = `
            <div class="ticker-slide">
                <span class="icon">🚀</span> ${formatHighlight(item1)}
            </div>
            ${events.length > 1 ? `
            <div class="ticker-slide">
                <span class="icon">📊</span> ${formatHighlight(item2)}
            </div>
            ` : ''}
        `;
    }

    function formatHighlight(text) {
        // Simple regex to highlight company names or key words if they are uppercase
        return text.replace(/([A-Z]{2,})/g, '<span class="highlight">$1</span>');
    }

    async function rotate() {
        if (events.length <= 1) return;

        // Slide up
        content.style.transform = 'translateY(-100%)';
        
        setTimeout(async () => {
            currentIndex = (currentIndex + 2) % events.length;
            
            // If we are about to loop, maybe fetch fresh data
            if (currentIndex === 0) {
                events = await fetchTickerEvents();
                if (events.length === 0) events = ["No new updates at the moment."];
            }
            
            renderSlide(currentIndex);
            content.style.transition = 'none';
            content.style.transform = 'translateY(0)';
            
            // Force reflow
            content.offsetHeight;
            content.style.transition = 'transform 0.8s cubic-bezier(0.645, 0.045, 0.355, 1)';
        }, 800);
    }

    renderSlide(0);
    setInterval(rotate, 5000); // Change every 5 seconds
}

async function fetchTickerEvents() {
    try {
        const response = await fetch('/api/stats/live-ticker');
        return await response.json();
    } catch (err) {
        console.error('Ticker fetch failed:', err);
        return [];
    }
}
