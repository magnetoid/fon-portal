FROM node:24.24.0-bookworm-slim
# Reads the text inside uploaded PDFs, for the search.
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci
COPY . .
# Uploaded files. The platform keeps a volume here, and an empty volume takes over the owner of the folder.
RUN npm run build && chown -R node:node .next && mkdir -m 700 /data && chown node:node /data
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0"]
