// ReplyBoost OSS - Content Script
// Handles generating and injecting AI replies on Twitter, Reddit, LinkedIn, and Facebook

// Listen for messages from background script
chrome.runtime.onMessage.addListener(async (message) => {
  if (message.type !== 'GENERATE_REPLY') return;

  const selectedText = message.text?.trim();
  if (!selectedText) {
    showNotification('Please select some text first.', 'error');
    return;
  }

  // Detect platform
  const platform = detectPlatform();

  try {
    // Show loading indicator
    showNotification('Generating reply...', 'loading');

    // Get settings from storage
    const settings = await chrome.storage.local.get([
      'provider',
      'apiKey',
      'customEndpoint',
      'model',
      'systemPrompt'
    ]);

    if (!settings.provider || !settings.apiKey || !settings.model) {
      showNotification('Please configure your API settings first.', 'error');
      chrome.runtime.sendMessage({ type: 'OPEN_SETTINGS' });
      return;
    }

    // Generate reply using AI
    const reply = await generateReply(settings, selectedText, platform);

    if (!reply) {
      showNotification('No reply generated. Please try again.', 'error');
      return;
    }

    // Inject the reply into the appropriate input
    const injected = injectReply(platform, reply);

    if (injected) {
      showNotification('Reply generated! ✨', 'success');
    } else {
      // Fallback: copy to clipboard
      await navigator.clipboard.writeText(reply);
      showNotification('Reply copied to clipboard (no input found)', 'success');
    }

  } catch (err) {
    console.error('ReplyBoost Error:', err);
    showNotification(`Error: ${err.message}`, 'error');
  }
});

// Detect which platform we're on
function detectPlatform() {
  const hostname = location.hostname;

  if (hostname.includes('twitter.com') || hostname.includes('x.com')) {
    return 'twitter';
  } else if (hostname.includes('reddit.com')) {
    return 'reddit';
  } else if (hostname.includes('linkedin.com')) {
    return 'linkedin';
  } else if (hostname.includes('facebook.com')) {
    return 'facebook';
  }

  return 'unknown';
}

// Generate reply using the configured AI provider
async function generateReply(settings, selectedText, platform) {
  const { provider, apiKey, customEndpoint, model, systemPrompt } = settings;

  // Default system prompt if not set
  const defaultPrompt = `You are an expert at writing engaging, casual social media replies.
- Match the platform's tone (Reddit: conversational, Twitter: concise, LinkedIn: professional)
- Be helpful and add value to the conversation
- Never be spammy or promotional
- Keep Twitter replies under 280 characters
- Sound human, not robotic`;

  const finalSystemPrompt = systemPrompt || defaultPrompt;

  const userMessage = `Generate a reply for this ${platform} post/comment:

"${selectedText}"

Write only the reply text, nothing else.`;

  let endpoint, headers, body, extractReply;

  switch (provider) {
    case 'openai':
      endpoint = 'https://api.openai.com/v1/chat/completions';
      headers = {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      };
      body = JSON.stringify({
        model: model,
        messages: [
          { role: 'system', content: finalSystemPrompt },
          { role: 'user', content: userMessage }
        ],
        max_tokens: 300,
        temperature: 0.8
      });
      extractReply = (data) => data.choices?.[0]?.message?.content?.trim();
      break;

    case 'gemini':
      endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      headers = { 'Content-Type': 'application/json' };
      body = JSON.stringify({
        systemInstruction: { parts: [{ text: finalSystemPrompt }] },
        contents: [{ parts: [{ text: userMessage }] }],
        generationConfig: {
          maxOutputTokens: 300,
          temperature: 0.8
        }
      });
      extractReply = (data) => data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      break;

    case 'openrouter':
      endpoint = 'https://openrouter.ai/api/v1/chat/completions';
      headers = {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'chrome-extension://replyboost-oss',
        'X-Title': 'ReplyBoost OSS'
      };
      body = JSON.stringify({
        model: model,
        messages: [
          { role: 'system', content: finalSystemPrompt },
          { role: 'user', content: userMessage }
        ],
        max_tokens: 300,
        temperature: 0.8
      });
      extractReply = (data) => data.choices?.[0]?.message?.content?.trim();
      break;

    case 'custom':
      endpoint = customEndpoint;
      headers = {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      };
      body = JSON.stringify({
        model: model,
        messages: [
          { role: 'system', content: finalSystemPrompt },
          { role: 'user', content: userMessage }
        ],
        max_tokens: 300,
        temperature: 0.8
      });
      extractReply = (data) => data.choices?.[0]?.message?.content?.trim();
      break;

    default:
      throw new Error('Invalid provider configured');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: headers,
    body: body
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `API Error: ${response.status}`);
  }

  const data = await response.json();
  return extractReply(data);
}

// Inject reply into the platform's text input
function injectReply(platform, reply) {
  switch (platform) {
    case 'twitter':
      return injectTwitter(reply);
    case 'reddit':
      return injectReddit(reply);
    case 'linkedin':
      return injectLinkedIn(reply);
    case 'facebook':
      return injectFacebook(reply);
    default:
      return false;
  }
}

// Twitter/X injection
function injectTwitter(reply) {
  // Try the new Twitter (X) editor
  const draftEditor = document.querySelector('[data-testid="tweetTextarea_0"]');
  if (draftEditor) {
    draftEditor.focus();
    document.execCommand('insertText', false, reply);
    draftEditor.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return true;
  }

  // Try Draft.js editor (older Twitter)
  const blocks = document.querySelectorAll('.public-DraftStyleDefault-block');
  for (const block of blocks) {
    const span = block.querySelector('span[data-offset-key]');
    const br = span?.querySelector('br[data-text="true"]');
    if (br) {
      const textSpan = document.createElement('span');
      textSpan.setAttribute('data-text', 'true');
      textSpan.textContent = reply;
      span.replaceChild(textSpan, br);

      const editable = block.closest('[contenteditable="true"]');
      if (editable) {
        editable.focus();
        editable.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    }
  }

  // Generic contenteditable fallback
  const contentEditable = document.querySelector('[contenteditable="true"][role="textbox"]');
  if (contentEditable) {
    contentEditable.focus();
    document.execCommand('insertText', false, reply);
    return true;
  }

  return false;
}

// Reddit injection
function injectReddit(reply) {
  // New Reddit (Lexical editor)
  const lexicalEditor = document.querySelector('div[contenteditable="true"][data-lexical-editor="true"]');
  if (lexicalEditor) {
    lexicalEditor.focus();
    document.execCommand('insertText', false, reply);
    lexicalEditor.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return true;
  }

  // Old Reddit / Shreddit
  const shredditEditor = document.querySelector('shreddit-composer textarea, div[slot="rte"] [contenteditable="true"]');
  if (shredditEditor) {
    if (shredditEditor.tagName === 'TEXTAREA') {
      shredditEditor.value = reply;
      shredditEditor.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      shredditEditor.focus();
      document.execCommand('insertText', false, reply);
    }
    return true;
  }

  // Generic textarea fallback
  const textarea = document.querySelector('.usertext-edit textarea, [name="text"]');
  if (textarea) {
    textarea.value = reply;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  return false;
}

// LinkedIn injection
function injectLinkedIn(reply) {
  // LinkedIn comment box
  const commentBox = document.querySelector('.comments-comment-box__form-container .ql-editor, .ql-editor[contenteditable="true"]');
  if (commentBox) {
    commentBox.focus();
    document.execCommand('insertText', false, reply);
    commentBox.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return true;
  }

  // LinkedIn message box
  const messageBox = document.querySelector('.msg-form__contenteditable, [contenteditable="true"][role="textbox"]');
  if (messageBox) {
    messageBox.focus();
    document.execCommand('insertText', false, reply);
    messageBox.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return true;
  }

  return false;
}

// Facebook injection
function injectFacebook(reply) {
  // Facebook comment/post box
  const contentEditable = document.querySelector('[contenteditable="true"][role="textbox"], .notranslate._5rpu[contenteditable="true"]');
  if (contentEditable) {
    contentEditable.focus();
    document.execCommand('insertText', false, reply);
    contentEditable.dispatchEvent(new InputEvent('input', { bubbles: true }));
    return true;
  }

  return false;
}

// Show a notification toast
function showNotification(message, type = 'info') {
  // Remove existing notification
  const existing = document.getElementById('replyboost-notification');
  if (existing) existing.remove();

  const notification = document.createElement('div');
  notification.id = 'replyboost-notification';
  notification.innerHTML = `
    <style>
      #replyboost-notification {
        position: fixed;
        bottom: 20px;
        right: 20px;
        padding: 12px 20px;
        border-radius: 8px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        font-size: 14px;
        font-weight: 500;
        z-index: 999999;
        animation: slideIn 0.3s ease;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      }
      #replyboost-notification.success {
        background: linear-gradient(135deg, #22c55e, #16a34a);
        color: white;
      }
      #replyboost-notification.error {
        background: linear-gradient(135deg, #ef4444, #dc2626);
        color: white;
      }
      #replyboost-notification.loading {
        background: linear-gradient(135deg, #6366f1, #4f46e5);
        color: white;
      }
      #replyboost-notification.info {
        background: linear-gradient(135deg, #3b82f6, #2563eb);
        color: white;
      }
      @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
      }
    </style>
    ${type === 'loading' ? '⏳ ' : ''}${message}
  `;
  notification.className = type;
  document.body.appendChild(notification);

  // Auto-remove after delay (except loading)
  if (type !== 'loading') {
    setTimeout(() => {
      notification.style.animation = 'slideIn 0.3s ease reverse';
      setTimeout(() => notification.remove(), 300);
    }, 3000);
  }
}
