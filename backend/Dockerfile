# backend/Dockerfile
FROM node:20-alpine

WORKDIR /app

# Copy only package.json and install deps
COPY package.json ./

# Install dependencies (production only)
# Using npm install because we don't have package-lock.json
RUN npm install 

# Now copy the rest of the backend source code
COPY . .

# Default envs (overridden by .env or App Runner)
ENV NODE_ENV=production
ENV PORT=5001

# Port your app listens on
EXPOSE 5001

# Start your backend (we know your entry is src/server.js)
CMD ["node", "src/server.js"]
