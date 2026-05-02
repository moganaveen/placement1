/**
 * PlaceMe AI Assistant Logic
 */
const chatbotToggler = document.querySelector(".chatbot-toggler");
const chatbot = document.querySelector(".chatbot");
const chatbox = document.querySelector(".chatbox");
const chatInput = document.querySelector(".chat-input textarea");
const sendChatBtn = document.querySelector(".chat-input span");

let userMessage = null; 

const createChatLi = (message, className) => {
    const chatLi = document.createElement("li");
    chatLi.classList.add("chat", `${className}`);
    let chatContent = className === "outgoing" ? `<p></p>` : `<span>🤖</span><p></p>`;
    chatLi.innerHTML = chatContent;
    chatLi.querySelector("p").textContent = message;
    return chatLi; 
}

const generateResponse = async (chatLi) => {
    const message = userMessage;
    const messageElement = chatLi.querySelector("p");

    try {
        const data = await Api.post('/students/ai/chatbot', { message });
        // Handle markdown-like formatting (bold and lists)
        let reply = data.reply
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\n/g, '<br>')
            .replace(/- (.*?)(<br>|$)/g, '• $1$2');
        
        messageElement.innerHTML = reply;
    } catch (err) {
        messageElement.textContent = "Oops! I encountered an error. Please try again.";
        console.error(err);
    } finally {
        chatbox.scrollTo(0, chatbox.scrollHeight);
        // Voice feedback
        if (window.speechSynthesis && typeof speakResponse === 'function') {
            speakResponse(messageElement.textContent.substring(0, 100));
        }
    }
}

const handleChat = () => {
    userMessage = chatInput.value.trim();
    if(!userMessage) return;

    chatInput.value = "";
    chatInput.style.height = `40px`;

    chatbox.appendChild(createChatLi(userMessage, "outgoing"));
    chatbox.scrollTo(0, chatbox.scrollHeight);
    
    setTimeout(() => {
        const incomingChatLi = createChatLi("Thinking...", "incoming");
        chatbox.appendChild(incomingChatLi);
        chatbox.scrollTo(0, chatbox.scrollHeight);
        generateResponse(incomingChatLi);
    }, 600);
}

// Support for suggestion chips
window.handleSuggestion = (suggestion) => {
    chatInput.value = suggestion;
    handleChat();
}

chatbotToggler.addEventListener("click", () => document.body.classList.toggle("show-chatbot"));

chatInput.addEventListener("input", () => {
    chatInput.style.height = `40px`;
    chatInput.style.height = `${chatInput.scrollHeight}px`;
});

chatInput.addEventListener("keydown", (e) => {
    if(e.key === "Enter" && !e.shiftKey && window.innerWidth > 800) {
        e.preventDefault();
        handleChat();
    }
});

sendChatBtn.addEventListener("click", handleChat);

// Helper for Voice Integration (if voice.js supports it)
function speakResponse(text) {
    if (typeof voiceAssistant !== 'undefined' && voiceAssistant.speak) {
        voiceAssistant.speak(text);
    }
}
