FROM node:24-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run check && npm prune --omit=dev
FROM docker:29-cli AS cli
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
RUN mkdir data && chown node:node data
USER node
LABEL dev.kleveland.cinco=image
ARG RELEASE=dev
ENV RELEASE=$RELEASE
CMD ["node","dist/gateway.mjs"]
FROM runtime AS controller
USER root
COPY --from=cli /usr/local/bin/docker /usr/local/bin/docker
CMD ["node","dist/controller.mjs"]
