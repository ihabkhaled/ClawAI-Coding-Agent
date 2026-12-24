# syntax=docker/dockerfile:1
# A tiny fake app for proving the desktop driver. Fake data only. Build the base first:
#   docker build --tag clawai-desktop-t16:local resources/desktop
#   docker build --tag clawai-desktop-t16-app:local resources/desktop/test-app
FROM clawai-desktop-t16:local
USER root
RUN apt-get update \
  && apt-get install --yes --no-install-recommends gir1.2-gtk-3.0 \
  && rm -rf /var/lib/apt/lists/*
COPY --chmod=0755 start /opt/clawai/app/start
COPY --chmod=0444 app.py /opt/clawai/app/app.py
USER 10001:10001
