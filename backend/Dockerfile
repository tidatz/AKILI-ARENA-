FROM node:24-alpine
WORKDIR /app
COPY package.json server.mjs abliner.mjs bootstrap.mjs ./
COPY public ./public
ENV NODE_ENV=production
ENV PORT=3000
ENV ARENA_DB=/data/arena/arena.sqlite
ENV ARENA_SECURE_COOKIE=1
RUN mkdir -p /data/arena && chown node:node /data/arena && chmod 700 /data/arena
EXPOSE 3000
CMD ["node","bootstrap.mjs"]
