FROM node:22-slim

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 4200

# --host 0.0.0.0 makes ng serve reachable outside the container
# --poll 500 handles file watching on Mac/Windows (inotify unreliable in Docker)
CMD ["npx", "ng", "serve", "--host", "0.0.0.0", "--poll", "500"]
