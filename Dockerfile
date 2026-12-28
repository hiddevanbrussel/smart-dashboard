FROM node:24-alpine
RUN apk add --no-cache tzdata
ENV NODE_ENV=production \
    TZ=Europe/Amsterdam \
    PORT=8098 \
    BIND=0.0.0.0 \
    DATA_DIR=/data
WORKDIR /app
COPY package.json server.cjs ./
COPY lib ./lib
COPY public ./public
COPY pro ./pro
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8098
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO /dev/null http://127.0.0.1:8098/ || exit 1
CMD ["node", "server.cjs"]
