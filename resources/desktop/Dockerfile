# syntax=docker/dockerfile:1
# The only place `desktop.screen` may look at or act on (ADR 0010). Build it from this folder:
#   docker build --tag clawai-desktop:local resources/desktop
# To test an app, derive an image that adds /opt/clawai/app/start (an executable that starts the app):
#   FROM clawai-desktop:local
#   USER root
#   COPY my-app /opt/clawai/app
#   USER 10001:10001
# The extension starts it with no network, no mounts, no capabilities and a read-only root;
# nothing in this file can widen that, because the flags are the extension's and are checked after start.
FROM debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c

RUN apt-get update \
  && apt-get install --yes --no-install-recommends \
    at-spi2-core \
    dbus \
    fonts-dejavu-core \
    fonts-noto-core \
    gir1.2-atspi-2.0 \
    libatk-adaptor \
    openbox \
    python3 \
    python3-gi \
    python3-pil \
    python3-xlib \
    xdotool \
    xfonts-base \
    xvfb \
  && rm -rf /var/lib/apt/lists/* \
  && find / -xdev -type f -perm /6000 -exec chmod a-s {} + \
  && groupadd --gid 10001 desktop \
  && useradd --uid 10001 --gid 10001 --no-create-home --home-dir /home/desktop --shell /usr/sbin/nologin desktop \
  && mkdir -p /opt/clawai/app /home/desktop

COPY --chmod=0444 desktop_driver.py desktop-rules.json openbox-rc.xml /opt/clawai/

USER 10001:10001
ENTRYPOINT ["/usr/bin/python3", "-I", "/opt/clawai/desktop_driver.py", "serve"]
