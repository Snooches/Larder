# syntax=docker/dockerfile:1

# Stock Caddy has no DNS provider modules, and DuckDNS is needed for the
# DNS-01 challenge: the server isn't reachable from the internet, so the
# certificate authority can't verify the name over HTTP.
FROM caddy:2-builder AS build
RUN xcaddy build --with github.com/caddy-dns/duckdns@v0.5.0

FROM caddy:2
COPY --from=build /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile
