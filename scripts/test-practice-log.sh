#!/usr/bin/env bash
# The browser journeys use Redis. Exercise the production SDK against a fresh
# DynamoDB Local table as well, without granting AWS access to the test runner.
set -euo pipefail
image=amazon/dynamodb-local@sha256:6ada631ec7aa5fc83446855eb17233e3dad184fec47477e8140c6c569cfe0c86
container=$(docker run --rm --detach --publish 127.0.0.1::8000 "$image")
trap 'docker stop --time 1 "$container" >/dev/null' EXIT
export TEST_DYNAMODB_URL="http://$(docker port "$container" 8000/tcp)"
# Unauthenticated requests return HTTP 400 once the local server is ready.
curl --silent --show-error --retry 15 --retry-delay 1 --retry-all-errors --max-time 2 --output /dev/null "$TEST_DYNAMODB_URL"
npm test -- tests/integration/opening-blitz-practice.test.ts
