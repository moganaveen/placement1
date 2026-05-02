FROM node:20-alpine

WORKDIR /app

# Install dependencies first for better caching
COPY package*.json ./
RUN npm install --production

# Copy application files
COPY . .

# Set environment variables
ENV NODE_ENV=production
ENV PORT=3000
ENV DATABASE_PATH=/data/placement.db

# Make the start script executable
RUN chmod +x start.sh

# Expose the server port
EXPOSE 3000

# Run the startup script
CMD ["sh", "start.sh"]
