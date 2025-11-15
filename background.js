// background.js – CiteCheck Pro

/*
 * This service worker listens for messages from the content script
 * requesting citation verification.  When a citation is received it
 * sends a POST request to the configured verification API and returns
 * the result to the sender.  All cross‑origin requests are handled
 * here rather than in the content script.
 */

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Only handle the verifyCitation action
  if (request.action === 'verifyCitation') {
    const citationToVerify = request.citation;
    console.log(`[background] Verifying: ${citationToVerify}`);
    // Replace with your deployed API URL.  For local development you
    // might set this to 'http://localhost:5000/check-citation'.
    const verificationApiUrl = 'http://localhost:5000/check-citation';
    fetch(verificationApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Optionally include an authorization header if required by your API
        // 'Authorization': 'Bearer YOUR_SECRET_API_KEY',
      },
      body: JSON.stringify({ citation: citationToVerify }),
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`API returned status ${response.status}`);
        }
        return response.json();
      })
      .then((data) => {
        // Ensure we always send back a structured response
        sendResponse({
          status: data.status || 'success',
          isValid: data.isValid,
          details: data.details,
          isMostRecent: data.isMostRecent,
        });
      })
      .catch((error) => {
        console.error('[background] Verification API error:', error);
        sendResponse({
          status: 'error',
          isValid: false,
          details: `Verification failed: ${error.message}`,
          isMostRecent: false,
        });
      });
    // Indicate that we will reply asynchronously
    return true;
  }
});