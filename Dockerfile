FROM node:24-bookworm-slim
WORKDIR /app
COPY server.mjs ./
COPY public ./public
RUN mkdir -p /app/data && chown node:node /app/data
USER node
CMD ["node", "server.mjs"]
