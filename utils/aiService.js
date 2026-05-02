const { GoogleGenerativeAI } = require("@google/generative-ai");
const dotenv = require("dotenv");

dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GOOGLE_API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

class AIService {
    async getChatResponse(context, userMessage) {
        try {
            const { student, eligibleJobs, applications } = context;

            const prompt = `
You are the "PlaceMe Career Assistant", a helpful AI specialized in college placements.
Your goal is to guide students based on their profile and the current job market in our portal.

STUDENT PROFILE:
- Name: ${student.name}
- Department: ${student.department}
- CGPA: ${student.cgpa}

ELIGIBLE JOBS IN PORTAL:
${eligibleJobs.length > 0 ? eligibleJobs.map(j => `- ${j.company_name} (${j.role}, ${j.package_lpa} LPA)`).join('\n') : "No direct matches right now."}

STUDENT APPLICATIONS:
${applications.length > 0 ? applications.map(a => `- ${a.company_name}: Status=${a.status}${a.rejection_reason ? ", Reason="+a.rejection_reason : ""}${a.interview_date ? ", Interview="+a.interview_date : ""}`).join('\n') : "No applications yet."}

RULES:
1. Be friendly, encouraging, and concise.
2. If asked "Which companies can I apply?", use the ELIGIBLE JOBS list above.
3. If asked about skill improvement, give department-specific advice for ${student.department}.
4. If an interview is scheduled, focus on "Interview Preparation".
5. Use markdown for lists and bold text. Keep responses under 150 words.

USER MESSAGE: "${userMessage}"
`;

            const result = await model.generateContent(prompt);
            const response = await result.response;
            return response.text();
        } catch (error) {
            console.error("Gemini Error:", error);
            return "I'm having a bit of trouble thinking right now. Please try again in a moment!";
        }
    }
}

module.exports = new AIService();
