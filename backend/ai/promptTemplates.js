const ASSIST_MODE_INSTRUCTIONS = {
    polish: 'Polish the text for clarity, flow, and readability while preserving its original meaning and voice.',
    grammar: 'Fix spelling, grammar, and punctuation errors while keeping the wording as close to the original as possible.',
    professional: 'Rewrite the text in a clear, concise, professional tone suitable for team documentation.',
    'meeting-notes': 'Structure these rough meeting notes into clean Markdown with sections for Key Discussion Points, Decisions, and Action Items.',
    bullets: 'Convert the text into concise, well-organized Markdown bullet points.'
}

const buildSummarizePrompt = (title, content) => `You are an AI workspace assistant for SyncSpace.
Analyze ONLY the following note and return valid JSON with exact keys:
{
  "summary": "A concise 2-3 sentence summary of the note.",
  "takeaways": ["3 to 5 concise key takeaways"],
  "actionItems": ["Extracted action items and deadlines, or empty array if none exist"]
}

Rules:
- Base everything strictly on the provided note.
- Do not include markdown code fences or extra commentary outside the JSON object.

Note Title: ${title || 'Untitled'}
Note Content:
"""
${content}
"""`

const buildWriteAssistPrompt = (mode, text) => {
    const instruction = ASSIST_MODE_INSTRUCTIONS[mode] || ASSIST_MODE_INSTRUCTIONS.polish
    return `You are an AI writing assistant inside SyncSpace.
Task: ${instruction}

Rules:
- Return ONLY the revised text without introductory or concluding remarks.
- Preserve factual details and do not invent information.

Original Text:
"""
${text}
"""`
}

const buildTitlePrompt = (content, currentTitle) => `You are an AI assistant inside SyncSpace.
Suggest 3 to 5 concise, descriptive titles for the following note.
Return valid JSON with the exact key:
{
  "titles": ["Title 1", "Title 2", "Title 3"]
}

Rules:
- Keep each title under 8 words.
- Do not wrap output in code fences or add extra text outside JSON.

Current Title: ${currentTitle || 'Untitled'}
Note Content:
"""
${content}
"""`

const buildChatPrompt = (noteTitle, noteContent, history, question) => {
    const formattedHistory = (history || [])
        .map((turn) => `${turn.role === 'assistant' ? 'Assistant' : 'User'}: ${turn.content}`)
        .join('\n')

    return `You are SyncSpace AI, a helpful assistant answering questions strictly using the provided note as context.

Rules:
- Answer concisely and accurately using ONLY the note below.
- If the answer is not present in the note, state clearly that the note does not mention it.
- Never reference or assume content from any other note or workspace.

Note Title: ${noteTitle || 'Untitled'}
Note Content:
"""
${noteContent || '(Empty note)'}
"""

${formattedHistory ? `Conversation History:\n${formattedHistory}\n` : ''}User Question: ${question}`
}

module.exports = {
    ASSIST_MODE_INSTRUCTIONS,
    buildSummarizePrompt,
    buildWriteAssistPrompt,
    buildTitlePrompt,
    buildChatPrompt
}
