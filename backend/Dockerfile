FROM node:24-alpine
WORKDIR /app
COPY package.json server.mjs abliner.mjs ./
COPY public ./public
ENV PORT=3000
ENV ARENA_DB=/data/arena.sqlite
RUN mkdir /data && chown -R node:node /app /data
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
