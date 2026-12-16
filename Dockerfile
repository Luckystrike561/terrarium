# syntax=docker/dockerfile:1

# dist/ is plain JavaScript and assets, identical on every platform, so it is built once on the builder's own
# platform instead of under emulation for each target.
FROM --platform=$BUILDPLATFORM node:22.23.3-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY webview-ui/package.json webview-ui/
RUN npm ci
COPY . .
RUN npm run package

# The Godot web export, like dist/, is the same on every platform. The pinned editor and the web template it reads
# are hash-checked by the export script and stay in this stage and its cache mount, never in a layer the runtime
# copies. Comparing the checksums with the committed ones ships only the export the repository vouches for. Every
# .mjs is copied, not a list of the ones export.mjs imports today, so a module it starts importing is never left out.
FROM --platform=$BUILDPLATFORM node:22.23.3-trixie-slim AS godot
WORKDIR /app
COPY package.json ./
COPY scripts/godot/*.mjs scripts/godot/
COPY godot/ godot/
RUN --mount=type=cache,id=terrarium-godot,target=/app/.cache/godot \
  cp godot/web-export.sha256 /tmp/committed.sha256 \
  && npm run godot:export \
  && diff /tmp/committed.sha256 godot/web-export.sha256

FROM node:22.23.3-trixie-slim AS runtime
# The server resolves the herdr socket and its state directory from $HOME. Pinning it keeps those paths at
# the documented mount points when `--user` runs the container as a UID that has no passwd entry.
ENV HOME=/home/node
# SSH connections run OpenSSH's `ssh` to forward a remote herdr socket. Installed before the app is copied in, so
# a dependency or source change does not reinstall it.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssh-client \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY webview-ui/package.json webview-ui/
# The webview's dependencies are already bundled into dist/webview, so only the server's are installed.
# The root `prepare` script runs husky, a dev dependency this install leaves out.
RUN npm ci --omit=dev --ignore-scripts --workspace=server --include-workspace-root && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=godot /app/dist/godot ./dist/godot
# A named volume mounted here starts with this ownership, so the server can write to it as `node`. The base
# image's home is 0700, which would lock a `--user` UID out of the mounts below it.
RUN chmod 0755 /home/node && install -d -o node -g node /home/node/.terrarium
USER node
EXPOSE 8790
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8790/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["node", "dist/cli.js"]
CMD ["--provider", "herdr,omp", "--host", "0.0.0.0", "--port", "8790"]
