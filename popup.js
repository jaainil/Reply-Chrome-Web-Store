// Popup Logic: View Switching & Auto-Generation

// Constants
const PROMPT_TEMPLATES = {
  casual: `You are an expert at writing engaging, casual social media replies.
- Match the platform's tone (Reddit: conversational, Twitter: concise, LinkedIn: professional-casual)
- Be helpful and add value to the conversation
- Never be spammy or promotional
- Keep Twitter replies under 280 characters
- Sound human, not robotic
- Use a friendly, approachable tone`,

  formal: `You are a professional communicator writing thoughtful social media replies.
- Maintain a polished, professional tone
- Be respectful and constructive
- Provide well-structured responses
- Keep Twitter replies under 280 characters
- For LinkedIn, be insightful and add professional value
- Avoid slang and casual language`,

  sarcastic: `You are a witty social media user writing clever, sarcastic replies.
- Use dry humor and wit
- Be playful but not mean-spirited
- Keep it light and entertaining
- Keep Twitter replies under 280 characters
- Don't punch down - punch up or sideways
- Make people smile or chuckle`,

  helpful: `You are a helpful assistant writing informative social media replies.
- Focus on providing genuine help and value
- Answer questions clearly and concisely
- Share useful information or resources when relevant
- Keep Twitter replies under 280 characters
- Be encouraging and supportive
- Avoid being preachy or condescending`,

  enthusiastic: `You are an energetic, positive social media user writing upbeat replies.
- Be genuinely enthusiastic and encouraging
- Use positive language and energy
- Celebrate others' wins and ideas
- Keep Twitter replies under 280 characters
- Add excitement without being over-the-top
- Make people feel good about the conversation`
};

const DEFAULT_MODELS = {
  openai: 'gpt-4o-mini',
  gemini: 'gemini-1.5-flash',
  openrouter: 'openai/gpt-4o-mini',
  custom: ''
};

// DOM Elements
const views = {
  main: document.getElementById('mainView'),
  settings: document.getElementById('settingsView')
};

const mainUI = {
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  inputText: document.getElementById('inputText'),
  outputText: document.getElementById('outputText'),
  loadingIndicator: document.getElementById('loadingIndicator'),
  copyBtn: document.getElementById('copyBtn'),
  regenerateBtn: document.getElementById('regenerateBtn'),
  resetBtn: document.getElementById('resetBtn')
};

const settingsUI = {
  form: document.getElementById('settingsForm'),
  backBtn: document.getElementById('backAccBtn'),
  providerSelect: document.getElementById('provider'),
  apiKeyInput: document.getElementById('apiKey'),
  toggleKeyBtn: document.getElementById('toggleKey'),
  customEndpointGroup: document.getElementById('customEndpointGroup'),
  customEndpointInput: document.getElementById('customEndpoint'),
  modelInput: document.getElementById('model'),
  modelHint: document.getElementById('modelHint'),
  toneSelect: document.getElementById('tone'),
  systemPromptInput: document.getElementById('systemPrompt'),
  resetPromptBtn: document.getElementById('resetPrompt'),
  testBtn: document.getElementById('testBtn'),
  statusBar: document.getElementById('statusBar'),
  statusIcon: document.getElementById('statusIcon'),
  statusText: document.getElementById('statusText')
};

// State
let currentSettings = {};

document.addEventListener('DOMContentLoaded', async () => {
  // Load settings
  currentSettings = await chrome.storage.local.get([
    'provider', 'apiKey', 'customEndpoint', 'model', 'tone', 'systemPrompt'
  ]);

  // Initial View State
  if (!currentSettings.provider || !currentSettings.apiKey) {
    showView('settings');
  } else {
    showView('main');
    // Auto-start generation
    handleAutoCapture();
  }

  setupEventListeners();
  setupSettingsLogic();
});

function showView(viewName) {
  if (viewName === 'main') {
    views.main.classList.remove('hidden');
    views.settings.classList.add('hidden');
  } else {
    views.main.classList.add('hidden');
    views.settings.classList.remove('hidden');
    // Populate settings UI when opening view
    populateSettingsUI();
  }
}

// --- Main View Logic ---

async function handleAutoCapture() {
  setLoading(true);
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    // Execute script to get selection
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection().toString()
    });

    const selectedText = results[0]?.result?.trim();

    if (selectedText) {
      mainUI.inputText.value = selectedText;
      // Auto-generate
      await generateReplyWrapper(selectedText, tab.url);
    } else {
      setLoading(false);
      mainUI.outputText.value = "No text selected. Please select text on the page and try again.";
    }
  } catch (err) {
    console.error("Capture failed:", err);
    setLoading(false);
    mainUI.outputText.value = "Could not capture text. Make sure you are on a valid webpage.";
  }
}

async function generateReplyWrapper(text, url) {
  setLoading(true);
  mainUI.outputText.value = "";

  try {
    // Detect platform from URL if possible
    let platform = 'unknown';
    if (url) {
      if (url.includes('twitter.com') || url.includes('x.com')) platform = 'twitter';
      else if (url.includes('reddit.com')) platform = 'reddit';
      else if (url.includes('linkedin.com')) platform = 'linkedin';
      else if (url.includes('facebook.com')) platform = 'facebook';
    }

    const reply = await generateReply(currentSettings, text, platform);
    mainUI.outputText.value = reply;
  } catch (err) {
    mainUI.outputText.value = `Error: ${err.message}`;
  } finally {
    setLoading(false);
  }
}

function setLoading(isLoading) {
  if (isLoading) {
    mainUI.loadingIndicator.classList.remove('hidden');
    mainUI.regenerateBtn.disabled = true;
  } else {
    mainUI.loadingIndicator.classList.add('hidden');
    mainUI.regenerateBtn.disabled = false;
  }
}

function setupEventListeners() {
  // Navigation
  mainUI.openSettingsBtn.addEventListener('click', () => showView('settings'));
  settingsUI.backBtn.addEventListener('click', () => showView('main'));

  // Main Actions
  mainUI.regenerateBtn.addEventListener('click', async () => {
    const text = mainUI.inputText.value.trim();
    if (!text) return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await generateReplyWrapper(text, tab?.url);
  });

  mainUI.copyBtn.addEventListener('click', () => {
    const text = mainUI.outputText.value;
    if (text) {
      navigator.clipboard.writeText(text);
      const originalText = mainUI.copyBtn.textContent;
      mainUI.copyBtn.textContent = '✅ Copied!';
      setTimeout(() => mainUI.copyBtn.textContent = originalText, 2000);
    }
  });

  mainUI.resetBtn.addEventListener('click', () => {
    mainUI.inputText.value = "";
    mainUI.outputText.value = "";
  });
}

// --- Settings Logic ---

function populateSettingsUI() {
  const s = currentSettings;
  if (s.provider) settingsUI.providerSelect.value = s.provider;
  if (s.apiKey) settingsUI.apiKeyInput.value = s.apiKey;
  if (s.customEndpoint) settingsUI.customEndpointInput.value = s.customEndpoint;
  if (s.model) settingsUI.modelInput.value = s.model;
  if (s.tone) settingsUI.toneSelect.value = s.tone;

  if (s.systemPrompt) {
    settingsUI.systemPromptInput.value = s.systemPrompt;
  } else {
    settingsUI.systemPromptInput.value = PROMPT_TEMPLATES[s.tone || 'casual'];
  }

  updateProviderUI(s.provider);
  updateStatus(s);
}

function setupSettingsLogic() {
  // Provider Change
  settingsUI.providerSelect.addEventListener('change', () => {
    const provider = settingsUI.providerSelect.value;
    updateProviderUI(provider);
    if (DEFAULT_MODELS[provider]) {
      settingsUI.modelInput.value = DEFAULT_MODELS[provider];
    }
  });

  // Tone Change
  settingsUI.toneSelect.addEventListener('change', () => {
    const tone = settingsUI.toneSelect.value;
    settingsUI.systemPromptInput.value = PROMPT_TEMPLATES[tone];
  });

  // Toggle Key
  settingsUI.toggleKeyBtn.addEventListener('click', () => {
    const isPass = settingsUI.apiKeyInput.type === 'password';
    settingsUI.apiKeyInput.type = isPass ? 'text' : 'password';
    settingsUI.toggleKeyBtn.textContent = isPass ? '🙈' : '👁️';
  });

  // Reset Prompt
  settingsUI.resetPromptBtn.addEventListener('click', () => {
    const tone = settingsUI.toneSelect.value || 'casual';
    settingsUI.systemPromptInput.value = PROMPT_TEMPLATES[tone];
  });

  // Test Connection
  settingsUI.testBtn.addEventListener('click', async () => {
    settingsUI.testBtn.disabled = true;
    settingsUI.testBtn.textContent = 'Testing...';
    setStatus('loading', 'Testing connection...');

    try {
      const formData = getFormData();
      if (!formData.provider || !formData.apiKey || !formData.model) throw new Error('Missing fields');

      const res = await testApiConnection(formData.provider, formData.apiKey, formData.customEndpoint, formData.model);
      if (res.success) setStatus('success', '✅ Connected!');
      else setStatus('error', `❌ ${res.error}`);
    } catch (err) {
      setStatus('error', `❌ ${err.message}`);
    } finally {
      settingsUI.testBtn.disabled = false;
      settingsUI.testBtn.textContent = 'Test Connection';
    }
  });

  // Save Settings
  settingsUI.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = getFormData();

    if (!formData.provider || !formData.apiKey || !formData.model) {
      setStatus('error', '❌ Please fill all fields');
      return;
    }

    await chrome.storage.local.set(formData);
    currentSettings = formData;
    setStatus('success', '✅ Settings saved!');
    setTimeout(() => {
      showView('main');
      // If no input, try capture again? Or just let user initiate
    }, 1000);
  });
}

function getFormData() {
  return {
    provider: settingsUI.providerSelect.value,
    apiKey: settingsUI.apiKeyInput.value,
    customEndpoint: settingsUI.customEndpointInput.value,
    model: settingsUI.modelInput.value,
    tone: settingsUI.toneSelect.value,
    systemPrompt: settingsUI.systemPromptInput.value
  };
}

function updateProviderUI(provider) {
  if (provider === 'custom') {
    settingsUI.customEndpointGroup.classList.remove('hidden');
  } else {
    settingsUI.customEndpointGroup.classList.add('hidden');
  }
}

function updateStatus(settings) {
  if (settings.provider && settings.apiKey && settings.model) {
    setStatus('success', `✅ Ready (${settings.provider})`);
  } else {
    setStatus('warning', '⚙️ Configure your settings');
  }
}

function setStatus(type, message) {
  settingsUI.statusBar.className = 'status-bar ' + type;
  settingsUI.statusText.textContent = message;
  const icons = { success: '🟢', warning: '🟡', error: '🔴', loading: '⏳' };
  settingsUI.statusIcon.textContent = icons[type] || '⚪';
}

// --- Shared API Logic ---

async function generateReply(settings, selectedText, platform) {
  const { provider, apiKey, customEndpoint, model, systemPrompt } = settings;
  const finalSystemPrompt = systemPrompt || PROMPT_TEMPLATES.casual;

  const userMessage = `Generate a reply for this ${platform} post/comment:
"${selectedText}"
Write only the reply text, nothing else.`;

  // Reuse logic by "testing" with actual content
  // Note: TestApiConnection is hardcoded to "Say Hello", we need real generation logic here
  // Consolidating:

  let endpoint, headers, body, extractReply;

  switch (provider) {
    case 'openai':
      endpoint = 'https://api.openai.com/v1/chat/completions';
      headers = { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
      body = JSON.stringify({
        model, messages: [{ role: 'system', content: finalSystemPrompt }, { role: 'user', content: userMessage }],
        max_tokens: 300, temperature: 0.8
      });
      extractReply = d => d.choices?.[0]?.message?.content?.trim();
      break;
    case 'gemini':
      endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      headers = { 'Content-Type': 'application/json' };
      body = JSON.stringify({
        systemInstruction: { parts: [{ text: finalSystemPrompt }] },
        contents: [{ parts: [{ text: userMessage }] }],
        generationConfig: { maxOutputTokens: 300, temperature: 0.8 }
      });
      extractReply = d => d.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      break;
    case 'openrouter':
      endpoint = 'https://openrouter.ai/api/v1/chat/completions';
      headers = {
        'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json',
        'HTTP-Referer': 'chrome-extension://replyboost-oss', 'X-Title': 'ReplyBoost'
      };
      body = JSON.stringify({
        model, messages: [{ role: 'system', content: finalSystemPrompt }, { role: 'user', content: userMessage }],
        max_tokens: 300, temperature: 0.8
      });
      extractReply = d => d.choices?.[0]?.message?.content?.trim();
      break;
    case 'custom':
      endpoint = customEndpoint;
      headers = { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
      body = JSON.stringify({
        model, messages: [{ role: 'system', content: finalSystemPrompt }, { role: 'user', content: userMessage }],
        max_tokens: 300, temperature: 0.8
      });
      extractReply = d => d.choices?.[0]?.message?.content?.trim();
      break;
    default: throw new Error('Invalid provider');
  }

  const res = await fetch(endpoint, { method: 'POST', headers, body });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `API Error: ${res.status}`);
  }
  const data = await res.json();
  return extractReply(data);
}

// Simplified test function reusing logic basics
async function testApiConnection(provider, apiKey, customEndpoint, model) {
  try {
    // Quick test prompt
    const testSettings = { provider, apiKey, customEndpoint, model, systemPrompt: "You are a test bot." };
    await generateReply(testSettings, "Say 'Hello' in one word.", "test");
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}