#!/usr/bin/env bash
# Checks a deployment from the outside, without changing any data.
# Usage: ops/smoke.sh https://decisions.example.com 1.0.0
set -euo pipefail
url=${1:?address is required}
version=${2:?expected version is required}

status() { curl --silent --max-time 5 --output /dev/null --write-out '%{http_code}' "$1"; }
check() {
  if [ "$2" != "$3" ]; then
    echo "FAILED: $1 (expected $2, got $3)"
    exit 1
  fi
  echo "ok: $1"
}

check 'ready, with its database' 200 "$(status "$url/health/ready")"
running=$(curl --silent --max-time 5 "$url/health/live" | sed -E 's/.*"version":"([^"]*)".*/\1/')
check 'expected version is running' "$version" "$running"
check 'web page loads' 200 "$(status "$url/")"
check 'API refuses anonymous users' 401 "$(status "$url/api/v1/projects")"
check 'metrics are not public' 404 "$(status "$url/metrics")"
