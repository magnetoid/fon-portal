#!/usr/bin/env python3
"""Used by "manage.sh model". Reads a key from the input, asks the AI service for its models, and prints their names.

Ends with 2 when the service refuses the key, and with 3 when it cannot be asked. The key is never printed.
It runs on the server itself, so it needs nothing but Python 3.6."""
import json
import sys
import urllib.error
import urllib.request

LISTS = {
    "openrouter": "https://openrouter.ai/api/v1/models",
    "openai-api": "https://api.openai.com/v1/models",
    "gemini": "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000",
    "deepseek": "https://api.deepseek.com/v1/models",
    "alibaba": "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/models",
    "xai": "https://api.x.ai/v1/models",
    "kimi-coding": "https://api.moonshot.ai/v1/models",
    "zai": "https://api.z.ai/api/paas/v4/models",
    "anthropic": "https://api.anthropic.com/v1/models?limit=1000",
}


class Stay(urllib.request.HTTPRedirectHandler):
    """A key never follows to another address."""

    def redirect_request(self, *_):
        return None


def get(url, headers):
    request = urllib.request.Request(url, headers=dict(headers, Accept="application/json"))
    with urllib.request.build_opener(Stay).open(request, timeout=20) as r:
        return json.loads(r.read().decode("utf-8"))


def names(service, data):
    """Only models that can use tools, as far as the service tells: without tools Janus cannot look anything up."""
    if service == "gemini":
        return [m["name"].split("/", 1)[-1] for m in data.get("models", []) if "generateContent" in m.get("supportedGenerationMethods", [])]
    found = data.get("data", [])
    if service == "openrouter":
        found = [m for m in found if "tools" in (m.get("supported_parameters") or [])]
    return [m["id"] for m in found]


def main(service):
    key = sys.stdin.readline().strip()
    if service == "gemini":
        headers = {"x-goog-api-key": key}
    elif service == "anthropic":
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
    else:
        headers = {"Authorization": "Bearer " + key}
    try:
        if service == "openrouter":  # Its list is open to everybody, so the key is asked about apart.
            get("https://openrouter.ai/api/v1/key", headers)
        print("\n".join(sorted(names(service, get(LISTS[service], headers)))))
    except urllib.error.HTTPError as e:
        return 2 if e.code in (400, 401, 403) else 3
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
