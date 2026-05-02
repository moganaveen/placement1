#!/bin/sh

# If /data exists (persistent volume is attached), use it
if [ -d "/data" ]; then
  if [ ! -f /data/placement.db ]; then
    echo "First start with volume. Copying database..."
    cp /app/placement.db /data/placement.db || echo "No database to copy."
  fi
  export DATABASE_PATH=/data/placement.db
else
  echo "Running without persistent volume. Data will reset on restart."
  export DATABASE_PATH=/app/placement.db
fi

# Start the server
node server.js
