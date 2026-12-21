#!/bin/sh
# Pokreće server sa praznom bazom i izvršava end-to-end test
pkill -f "uvicorn main:app --port 8765" 2>/dev/null; sleep 1
rm -rf /tmp/mnj && mkdir -p /tmp/mnj/shots
cd "$(dirname "$0")/../backend"
MNJENJE_ADMIN_PASSWORD=demo123 MNJENJE_DB=/tmp/mnj/e2e.db nohup python3 -m uvicorn main:app --port 8765 > /tmp/mnj/server.log 2>&1 &
sleep 2
cd ../tests && python3 e2e_test.py
