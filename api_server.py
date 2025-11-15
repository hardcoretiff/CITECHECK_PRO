"""
CiteCheck Pro Verification API Server
-----------------------------------

This module implements a simple Flask application that acts as the back‑end
for the CiteCheck Pro browser extension.  It exposes a single POST endpoint
`/check-citation` which accepts a JSON payload containing a `citation`
string and returns a JSON response describing whether the citation is
valid, the name of the case (if found), and whether the cited authority is
the most recent controlling decision on the matter.  The core lookup is
delegated to the CourtListener API.  If you have access to a proprietary
citator service such as LexisNexis Shepard’s or Thomson Reuters KeyCite,
you can extend this handler to query those services for citator
information (e.g. to determine if the cited case has been overruled or if
a later decision controls the same legal issue).
"""

from flask import Flask, request, jsonify
import requests
import os
from typing import Optional

app = Flask(__name__)

# Configure API keys via environment variables for security.  You should
# set COURTLISTENER_API_KEY and, if available, LEXISNEXIS_API_KEY on your
# deployment platform rather than hard‑coding them here.
COURTLISTENER_API_KEY = os.environ.get("COURTLISTENER_API_KEY", "YOUR_DEFAULT_KEY")
LEXISNEXIS_API_KEY = os.environ.get("LEXISNEXIS_API_KEY")


def check_citation_courtlistener(citation: str) -> Optional[dict]:
    """Query the CourtListener citation lookup endpoint for the given citation.

    Returns the first result dictionary on success, or None if no data
    or an error is encountered.  CourtListener returns a list of citation
    objects; we only use the first match.
    """
    url = "https://www.courtlistener.com/api/rest/v3/citation-lookup/"
    headers = {
        "Authorization": f"Token {COURTLISTENER_API_KEY}",
        "Content-Type": "application/json",
    }
    payload = {"text": citation}
    try:
        resp = requests.post(url, headers=headers, json=payload)
        resp.raise_for_status()
        data = resp.json()
        if isinstance(data, list) and data:
            return data[0]
    except requests.exceptions.RequestException:
        return None
    return None


def check_most_recent_with_shepards(case_name: str) -> bool:
    """Placeholder for a function that determines if the cited case is the
    most recent decision on the matter.

    In practice, this would require calling a proprietary citator service
    like Shepard’s (LexisNexis) or KeyCite (Westlaw) to obtain the
    treatment history and determine whether a later case overrules or
    supersedes the cited case.  Because those services do not provide
    unauthenticated, free APIs, this function simply returns True.

    To implement real recency checking:
    1. Obtain credentials for the LexisNexis or Westlaw API that includes
       citator data.
    2. Use the API to retrieve the citation history for `case_name`.
    3. Analyze the returned data to find the most recent controlling
       decision.  If `case_name` is not the most recent, return False.
    """
    if LEXISNEXIS_API_KEY is None:
        # Without a citator API key we cannot determine recency, so assume
        # the citation is the most recent.  In production you should
        # integrate with Shepard's or KeyCite here.
        return True
    # TODO: Integrate with LexisNexis or another citator API using
    # LEXISNEXIS_API_KEY.  For now we return True.
    return True


@app.route("/check-citation", methods=["POST"])
def verify_citation():
    """Endpoint to verify a legal citation.

    Expects a JSON body with a `citation` key.  Returns a JSON object
    containing the validity of the citation, a case name or error
    description, and a flag indicating whether the cited case appears to
    be the most recent decision on the matter (always True unless
    integrated with a citator service).
    """
    # Parse input
    try:
        data = request.get_json()
        citation_text = data.get("citation")
        if not citation_text:
            return jsonify({"status": "error", "message": "Missing 'citation' in request"}), 400
    except Exception as exc:
        return jsonify({"status": "error", "message": f"Invalid JSON: {exc}"}), 400

    # Step 1: Validate the citation using CourtListener
    cl_result = check_citation_courtlistener(citation_text)
    if cl_result is None:
        return jsonify({
            "status": "success",
            "isValid": False,
            "details": f"Hallucination: No match found for '{citation_text}'.",
            "isMostRecent": False
        })

    # Extract case information and status from CourtListener
    status = cl_result.get("status")
    clusters = cl_result.get("clusters", [])
    is_valid = status == 200 and bool(clusters)
    if is_valid:
        case_name = clusters[0].get("case_name")
        # Step 2: Determine if this is the most recent decision using citator (placeholder)
        is_most_recent = check_most_recent_with_shepards(case_name)
        return jsonify({
            "status": "success",
            "isValid": True,
            "details": case_name,
            "isMostRecent": is_most_recent
        })
    else:
        error_message = cl_result.get("error_message", "No valid case found in database.")
        return jsonify({
            "status": "success",
            "isValid": False,
            "details": f"Invalid/Unmatched: {error_message}",
            "isMostRecent": False
        })


if __name__ == "__main__":
    # For local testing: run python api_server.py
    app.run(debug=True, port=5000)