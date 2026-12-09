FROM node:22-alpine
WORKDIR /srv/daymark
COPY package.json ./
RUN npm install --omit=dev
COPY --chown=node:node server.mjs ./
COPY --chown=node:node app/ ./app/
RUN mkdir -p /data && chown node:node /data
ENV PORT=8080 DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8080
USER node
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["npm","start"]
