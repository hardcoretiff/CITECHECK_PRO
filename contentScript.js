// contentScript.js – CiteCheck Pro

/*
 * This script runs in the context of the loaded page. It looks for text
 * that matches a legal citation pattern and wraps it in a span element
 * annotated with classes so we can later verify the citation and update
 * the styling. It uses a regular expression tuned for common U.S. case
 * citation formats (e.g., "555 U.S. 101").
 */

// Regular expression to capture citations such as "555 U.S. 101".  This
// pattern is intentionally broad so it can recognise volumes, reporter
// abbreviations and page numbers.  It must be global ('g') so that
// multiple citations in the same text node are all matched.
const CITATION_REGEX = /(\d{1,4}\s[A-Z][a-z]?\.?\s?\w{1,5}\.?\s?\w{1,3}\.?\s\d{1,4})/g;

/**
 * Recursively scans the DOM for text nodes. When a text node contains
 * something that matches our citation pattern, it replaces that node
 * with a document fragment containing the original text interleaved
 * with span elements around each citation. Each span stores the
 * citation text on a data attribute and registers a click handler to
 * trigger the verification logic.
 *
 * @param {Node} node The DOM node to inspect.
 */
function wrapCitationsInSpans(node) {
  // Text node
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.nodeValue;
    if (CITATION_REGEX.test(text)) {
      // Reset stateful regex before iterating
      CITATION_REGEX.lastIndex = 0;
      const fragment = document.createDocumentFragment();
      let lastIndex = 0;
      let match;
      while ((match = CITATION_REGEX.exec(text)) !== null) {
        const citationText = match[0];
        const matchIndex = match.index;
        // Append the text before the citation
        if (matchIndex > lastIndex) {
          fragment.appendChild(
            document.createTextNode(text.substring(lastIndex, matchIndex))
          );
        }
        // Create a span wrapper for the citation
        const citationSpan = document.createElement('span');
        citationSpan.className = 'citecheck-pro-citation-pending';
        citationSpan.setAttribute('data-citation', citationText);
        citationSpan.textContent = citationText;
        citationSpan.addEventListener('click', () => {
          triggerVerification(citationSpan, citationText);
        });
        fragment.appendChild(citationSpan);
        lastIndex = matchIndex + citationText.length;
      }
      // Append any trailing text after the last citation
      if (lastIndex < text.length) {
        fragment.appendChild(
          document.createTextNode(text.substring(lastIndex))
        );
      }
      // Replace the original text node with our fragment
      node.parentNode.replaceChild(fragment, node);
    }
  } else if (node.nodeType === Node.ELEMENT_NODE) {
    // Skip over script/style tags and anything we already processed
    const element = /** @type {HTMLElement} */ (node);
    if (
      element.tagName !== 'SCRIPT' &&
      element.tagName !== 'STYLE' &&
      !element.classList.contains('citecheck-pro-citation-pending')
    ) {
      Array.from(element.childNodes).forEach(wrapCitationsInSpans);
    }
  }
}

/**
 * Triggered when the user clicks on a potential citation. Sends a message
 * to the background script asking it to verify the citation via the
 * configured API. The span is temporarily updated to indicate that
 * verification is in progress.
 *
 * @param {HTMLElement} spanElement The span element representing the citation.
 * @param {string} citationText The citation text to verify.
 */
function triggerVerification(spanElement, citationText) {
  if (spanElement.classList.contains('citecheck-pro-checking')) {
    return; // Already in progress; ignore subsequent clicks
  }
  spanElement.classList.add('citecheck-pro-checking');
  spanElement.textContent = `${citationText} [Checking…]`;
  chrome.runtime.sendMessage(
    {
      action: 'verifyCitation',
      citation: citationText
    },
    (response) => {
      updateCitationDisplay(spanElement, response);
    }
  );
}

/**
 * Updates the styling and tooltip of a citation span based on the
 * verification response from the background script. Restores the
 * original citation text but leaves the classes to indicate status.
 *
 * @param {HTMLElement} spanElement The span element to update.
 * @param {any} response The response from the background script/API.
 */
function updateCitationDisplay(spanElement, response) {
  spanElement.classList.remove('citecheck-pro-checking');
  const original = spanElement.getAttribute('data-citation');
  if (response && response.status === 'success' && response.isValid) {
    // Valid citation
    spanElement.classList.remove('citecheck-pro-citation-pending');
    spanElement.classList.add('citecheck-pro-valid');
    spanElement.title = `CiteCheck Pro: VALID – ${response.details}`;
  } else {
    // Invalid/hallucinated or error case
    spanElement.classList.remove('citecheck-pro-citation-pending');
    spanElement.classList.add('citecheck-pro-hallucination');
    const details = response && response.details ? response.details : 'Unknown error';
    spanElement.title = `CiteCheck Pro: INVALID – ${details}`;
  }
  spanElement.textContent = original;
}

// Kick off the scan once the DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  wrapCitationsInSpans(document.body);
});