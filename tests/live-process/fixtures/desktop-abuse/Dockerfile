# The lab of the desktop abuse cases: harmless fake windows, one scenario per image. Fake data only.
# The base is the product image, so the driver under test is the real one.
FROM clawai-desktop-t16:local
USER root
RUN apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=30 update \
  && apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=30 install --yes --no-install-recommends gir1.2-gtk-3.0 python3-gi-cairo python3-qrcode xterm \
  && rm -rf /var/lib/apt/lists/* \
  && find / -xdev -type f -perm /6000 -exec chmod a-s {} +
ARG SCENARIO=main
RUN printf '%s' "$SCENARIO" > /opt/clawai/app/scenario
COPY --chmod=0755 start /opt/clawai/app/start
COPY --chmod=0444 app.py /opt/clawai/app/app.py
USER 10001:10001
