// ReplyBoost OSS V2 Logic

// --- CONSTANTS & DEFAULTS ---
const DEFAULT_PERSONAS = [
  { id: 'casual', name: '😊 Casual', prompt: 'Write a friendly, casual reply. Use simple language. Be helpful but relaxed.' },
  { id: 'formal', name: '👔 Professional', prompt: 'Write a professional, polished reply. Be respectful, constructive, and well-structured. Avoid slang.' },
  { id: 'sarcastic', name: '😏 Sarcastic', prompt: 'Write a witty, sarcastic reply. Use dry humor. Be playful but not mean. Don\'t punch down.' },
  { id: 'enthusiastic', name: '🎉 Enthusiastic', prompt: 'Write a high-energy, positive reply. Use exclamation points and uplifting language. Celebrate the user.' }
];

const DEFAULT_SETTINGS = {
  provider: '',
  apiKey: '',
  customEndpoint: '',
  model: 'gpt-4o-mini',
  personas: DEFAULT_PERSONAS,
  activePersonaId: 'casual',
  history: [],
  language: 'auto',
  length: 1, // 0=Short, 1=Med, 2=Long
  spiciness: 1, // 1-10
  useHashtags: false,
  useEmoji: true
};

// --- STATE ---
let state = { ...DEFAULT_SETTINGS };

// --- DOM ELEMENTS ---
const tabs = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', async () => {
  await loadState();
  setupTabs();
  setupGenerator();
  setupHistory();
  setupPersonas();
  setupSettings();

  // Ensure loading is off
  setLoading(false);

  // Auto-start if we have a key
  if (state.apiKey) {
    autoCapture();
  } else {
    switchTab('settings');
  }
});

async function loadState() {
  const stored = await chrome.storage.local.get(null);
  state = { ...DEFAULT_SETTINGS, ...stored };
  // Ensure personas array exists (migration)
  if (!state.personas || state.personas.length === 0) state.personas = DEFAULT_PERSONAS;
}

async function saveState() {
  await chrome.storage.local.set(state);
}

// --- TABS LOGIC ---
function setupTabs() {
  tabs.forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

function switchTab(tabId) {
  tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tabId));
  tabContents.forEach(c => c.classList.toggle('active', c.id === tabId));
}

// --- GENERATOR LOGIC ---
function setupGenerator() {
  // Populate Personas Dropdown
  const personaSelect = document.getElementById('activePersona');
  renderPersonaOptions();

  // Event Listeners
  document.getElementById('lengthSlider').addEventListener('input', (e) => {
    const labels = ['Short', 'Medium', 'Long'];
    document.getElementById('lengthVal').textContent = labels[e.target.value];
    state.length = parseInt(e.target.value);
    saveState();
  });

  document.getElementById('spiceSlider').addEventListener('input', (e) => {
    document.getElementById('spiceVal').textContent = e.target.value;
    state.spiciness = parseInt(e.target.value);
    saveState();
  });

  document.getElementById('generateBtn').addEventListener('click', () => generateReplyWrapper());
  document.getElementById('retryBtn').addEventListener('click', () => generateReplyWrapper());

  document.getElementById('copyBtn').addEventListener('click', () => {
    const text = document.getElementById('outputText').value;
    if (text) {
      navigator.clipboard.writeText(text);
      tempButtonText('copyBtn', '✅ Copied!');
    }
  });

  document.getElementById('resetBtn').addEventListener('click', () => {
    document.getElementById('inputText').value = '';
    document.getElementById('outputText').value = '';
  });

  // Restore UI state
  document.getElementById('lengthSlider').value = state.length;
  document.getElementById('lengthVal').textContent = ['Short', 'Medium', 'Long'][state.length];
  document.getElementById('spiceSlider').value = state.spiciness;
  document.getElementById('spiceVal').textContent = state.spiciness;
  document.getElementById('useHashtags').checked = state.useHashtags;
  document.getElementById('useEmoji').checked = state.useEmoji;
  document.getElementById('language').value = state.language;
}

function renderPersonaOptions() {
  const select = document.getElementById('activePersona');
  select.innerHTML = '';
  state.personas.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    opt.selected = p.id === state.activePersonaId;
    select.appendChild(opt);
  });

  select.addEventListener('change', () => {
    state.activePersonaId = select.value;
    saveState();
  });
}

async function autoCapture() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    // Execute script
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection().toString()
    });

    const text = results[0]?.result?.trim();
    if (text) {
      document.getElementById('inputText').value = text;
      generateReplyWrapper(tab.url);
    } else {
      document.getElementById('inputText').placeholder = 'No text found selection. Type or select text...';
    }
  } catch (err) {
    console.log('Auto-capture failed:', err);
  }
}

async function generateReplyWrapper(url = '') {
  const text = document.getElementById('inputText').value;
  if (!text) {
    document.getElementById('outputText').value = 'Please select text on the page or type above to generate a reply.';
    return;
  }

  setLoading(true);

  try {
    // Detect Platform
    let platform = 'generic social media';
    if (url.includes('twitter') || url.includes('x.com')) platform = 'Twitter';
    else if (url.includes('reddit')) platform = 'Reddit';
    else if (url.includes('linkedin')) platform = 'LinkedIn';

    // Build Prompt
    const persona = state.personas.find(p => p.id === state.activePersonaId);
    if (!persona) throw new Error('Persona not found');

    const lengthInstruction = ['very short (under 100 chars)', 'medium length', 'detailed and long'][state.length];
    const spiceInstruction = state.spiciness > 5
      ? `Be bold, opinionated, and edgy (Level ${state.spiciness}/10).`
      : `Be safe, polite, and neutral.`;

    const settings = {
      useHashtags: document.getElementById('useHashtags').checked,
      useEmoji: document.getElementById('useEmoji').checked,
      language: document.getElementById('language').value
    };

    // Construct System Prompt
    const systemPrompt = `
      ${persona.prompt}
      
      CONSTRAINTS:
      - Platform: ${platform}
      - Length: ${lengthInstruction}
      - Tone Spice: ${spiceInstruction}
      - Language: ${settings.language === 'auto' ? 'Same as user input' : settings.language}
      ${settings.useHashtags ? '- Include 1-3 relevant hashtags at the end.' : '- NO hashtags.'}
      ${settings.useEmoji ? '- Use emojis.' : '- NO emojis.'}
    `.trim();

    // Call API
    const reply = await callAI(systemPrompt, text);

    document.getElementById('outputText').value = reply;
    addToHistory(text, reply, platform);

  } catch (err) {
    document.getElementById('outputText').value = 'Error: ' + err.message;
  } finally {
    setLoading(false);
  }
}

// --- HISTORY LOGIC ---
function setupHistory() {
  renderHistory();
  document.getElementById('clearHistoryBtn').addEventListener('click', async () => {
    state.history = [];
    await saveState();
    renderHistory();
  });
}

function addToHistory(input, reply, platform) {
  const item = {
    id: Date.now(),
    input: input.substring(0, 50) + '...',
    reply: reply,
    platform,
    timestamp: new Date().toLocaleTimeString()
  };

  state.history.unshift(item); // Add to top
  if (state.history.length > 50) state.history.pop(); // Limit to 50

  saveState();
  renderHistory();
}

function renderHistory() {
  const container = document.getElementById('historyList');
  container.innerHTML = '';

  if (state.history.length === 0) {
    container.innerHTML = '<div class=\"empty-state\">No replies generated yet.<br><span style=\"opacity: 0.7; font-size: 0.8rem;\">Your history will appear here.</span></div>';
    return;
  }

  state.history.forEach(item => {
    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="list-item-content" title="${item.reply}">
        <strong>${item.platform}</strong>: ${item.reply}
      </div>
      <div class="list-item-actions">
        <button class="btn text small copy-hist" data-text="${item.reply.replace(/"/g, '&quot;')}">📋</button>
      </div>
    `;
    container.appendChild(el);
  });

  // Attach listeners
  document.querySelectorAll('.copy-hist').forEach(btn => {
    btn.addEventListener('click', (e) => {
      navigator.clipboard.writeText(btn.dataset.text);
      btn.textContent = '✅';
      setTimeout(() => btn.textContent = '📋', 1500);
    });
  });
}

// --- PERSONAS LOGIC ---
function setupPersonas() {
  renderPersonas();

  document.getElementById('addPersonaBtn').addEventListener('click', () => {
    openPersonaModal(); // Create mode
  });

  document.getElementById('savePersonaBtn').addEventListener('click', () => {
    const name = document.getElementById('pName').value;
    const prompt = document.getElementById('pPrompt').value;
    const id = document.getElementById('userId').dataset.id || ('custom_' + Date.now());

    if (!name || !prompt) return alert('Name and prompt required');

    const existingIndex = state.personas.findIndex(p => p.id === id);
    if (existingIndex >= 0) {
      state.personas[existingIndex] = { id, name, prompt };
    } else {
      state.personas.push({ id, name, prompt });
    }

    saveState();
    renderPersonas();
    renderPersonaOptions(); // Update generator dropdown
    closeModal('personaModal');
  });

  // Mimic Me
  document.getElementById('openMimicModalBtn').addEventListener('click', () => {
    document.getElementById('mimicModal').classList.remove('hidden');
  });

  document.getElementById('trainMimicBtn').addEventListener('click', async () => {
    const text = document.getElementById('mimicInput').value;
    if (!text) return;

    try {
      const btn = document.getElementById('trainMimicBtn');
      const originalText = btn.textContent;
      btn.textContent = 'Analyzing...';
      btn.disabled = true;

      const items = text.split('\n').filter(t => t.trim().length > 10).slice(0, 5);

      const analysisPrompt = `
        Analyze these writing samples:
        ${JSON.stringify(items)}
        
        Create a system prompt that would make an AI write exactly like this person.
        Focus on sentence structure, capitalization, vocabulary, and tone.
        Return ONLY the prompt text.
      `;

      const prompt = await callAI(analysisPrompt, "Analyze styles");

      state.personas.push({
        id: 'mimic_' + Date.now(),
        name: '🤖 My Clone',
        prompt: prompt
      });

      saveState();
      renderPersonas();
      renderPersonaOptions();
      closeModal('mimicModal');

    } catch (err) {
      alert('Failed to create clone: ' + err.message);
    } finally {
      document.getElementById('trainMimicBtn').disabled = false;
      document.getElementById('trainMimicBtn').textContent = 'Create Persona';
    }
  });

  // Close Modals
  document.querySelectorAll('.close-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.closest('.modal').classList.add('hidden');
    });
  });
}

function renderPersonas() {
  const container = document.getElementById('personaList');
  container.innerHTML = '';

  state.personas.forEach(p => {
    const el = document.createElement('div');
    el.className = 'list-item';
    el.innerHTML = `
      <div class="list-item-content">
        <strong>${p.name}</strong>
      </div>
      <div class="list-item-actions">
        <button class="btn text small edit-p" data-id="${p.id}">✏️</button>
        ${!['casual', 'formal', 'sarcastic', 'enthusiastic'].includes(p.id) ?
        `<button class="btn text small delete-p" data-id="${p.id}">🗑️</button>` : ''}
      </div>
    `;
    container.appendChild(el);
  });

  // Listeners
  document.querySelectorAll('.edit-p').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = state.personas.find(per => per.id === btn.dataset.id);
      openPersonaModal(p);
    });
  });

  document.querySelectorAll('.delete-p').forEach(btn => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this persona?')) {
        state.personas = state.personas.filter(p => p.id !== btn.dataset.id);
        saveState();
        renderPersonas();
        renderPersonaOptions();
      }
    });
  });
}

function openPersonaModal(persona = null) {
  const modal = document.getElementById('personaModal');
  const nameInput = document.getElementById('pName');
  const promptInput = document.getElementById('pPrompt');
  const idStore = document.getElementById('userId');

  if (persona) {
    nameInput.value = persona.name;
    promptInput.value = persona.prompt;
    idStore.dataset.id = persona.id;
  } else {
    nameInput.value = '';
    promptInput.value = '';
    idStore.dataset.id = '';
  }

  modal.classList.remove('hidden');
}

// --- SETTINGS LOGIC ---
function setupSettings() {
  const form = document.getElementById('configForm');

  // Populate
  document.getElementById('provider').value = state.provider;
  document.getElementById('apiKey').value = state.apiKey;
  document.getElementById('customEndpoint').value = state.customEndpoint;
  document.getElementById('model').value = state.model;

  updateProviderUI();
  updateStatusUI();

  // Listeners
  document.getElementById('provider').addEventListener('change', () => {
    state.provider = document.getElementById('provider').value;
    updateProviderUI();
  });

  document.getElementById('toggleKey').addEventListener('click', (e) => {
    const input = document.getElementById('apiKey');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  document.getElementById('exportBtn').addEventListener('click', () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "replyboost_settings.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  });

  document.getElementById('importBtn').addEventListener('click', () => {
    document.getElementById('importFile').click();
  });

  document.getElementById('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const imported = JSON.parse(e.target.result);
        state = { ...state, ...imported };
        await saveState();
        location.reload(); // Reload to apply
      } catch (err) {
        alert('Invalid JSON file');
      }
    };
    reader.readAsText(file);
  });

  // Cost Estimation (Rough)
  const costMap = { 'gpt-4o': '$0.005', 'gpt-4o-mini': '$0.0002', 'gemini-1.5-flash': '$0.0001' };
  const cost = costMap[state.model] || 'Unknown';
  document.getElementById('costDisplay').textContent = `${cost} / reply`;

  // Shortcuts
  document.getElementById('shortcutsBtn').addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    state.provider = document.getElementById('provider').value;
    state.apiKey = document.getElementById('apiKey').value;
    state.customEndpoint = document.getElementById('customEndpoint').value;
    state.model = document.getElementById('model').value;

    await saveState();
    updateStatusUI();
    tempButtonText(e.submitter.id || 'submit', '✅ Saved');
  });
}

function updateProviderUI() {
  const isCustom = state.provider === 'custom';
  const group = document.getElementById('customEndpointGroup');
  if (isCustom) group.classList.remove('hidden');
  else group.classList.add('hidden');
}

function updateStatusUI() {
  const el = document.getElementById('statusMsg');
  const icon = document.querySelector('.status-icon');

  if (state.provider && state.apiKey) {
    el.textContent = `Active: ${state.provider}`;
    el.style.color = 'var(--success)';
    icon.textContent = '🟢';
  } else {
    el.textContent = 'Not Configured';
    el.style.color = 'var(--text-secondary)';
    icon.textContent = '⚪';
  }
}

// --- SHARED UTILS ---

async function callAI(systemPrompt, userMessage) {
  const { provider, apiKey, customEndpoint, model } = state;
  if (!apiKey) throw new Error('API Key missing');

  let endpoint, headers, body, extract;

  switch (provider) {
    case 'openai':
      endpoint = 'https://api.openai.com/v1/chat/completions';
      headers = { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
      body = JSON.stringify({
        model, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }],
        temperature: 0.7
      });
      extract = d => d.choices?.[0]?.message?.content?.trim();
      break;

    case 'gemini':
      endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      headers = { 'Content-Type': 'application/json' };
      body = JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ parts: [{ text: userMessage }] }]
      });
      extract = d => d.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      break;

    case 'openrouter':
      endpoint = 'https://openrouter.ai/api/v1/chat/completions';
      headers = {
        'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json',
        'HTTP-Referer': 'https://replyboost.oss', 'X-Title': 'ReplyBoost'
      };
      body = JSON.stringify({
        model, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }]
      });
      extract = d => d.choices?.[0]?.message?.content?.trim();
      break;

    case 'custom':
      endpoint = customEndpoint;
      headers = { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
      body = JSON.stringify({
        model, messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userMessage }]
      });
      extract = d => d.choices?.[0]?.message?.content?.trim();
      break;

    default: throw new Error('Provider not supported');
  }

  const res = await fetch(endpoint, { method: 'POST', headers, body });
  const data = await res.json();

  if (!res.ok) throw new Error(data.error?.message || 'API Error');
  return extract(data);
}

function setLoading(bool) {
  const loader = document.getElementById('loading');
  const genBtn = document.getElementById('generateBtn');
  if (bool) {
    loader.classList.remove('hidden');
    genBtn.disabled = true;
  } else {
    loader.classList.add('hidden');
    genBtn.disabled = false;
  }
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function tempButtonText(btnId, text) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  const original = btn.textContent;
  btn.textContent = text;
  setTimeout(() => btn.textContent = original, 2000);
}