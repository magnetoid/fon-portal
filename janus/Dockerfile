# Janus for the portal: only the program, without browsers, speech and the other extras of its own image.
# “homeassistant” is the smallest extra with the web server that Janus needs here.
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.18 /uv /usr/local/bin/uv
# One exact state of Janus. To take a newer one, change this and run "manage.sh up".
ARG JANUS_COMMIT=db78f83e38f9163d07a8131f7d3f4ccdc5e02627
ADD https://github.com/magnetoid/Janus-Agent/archive/${JANUS_COMMIT}.tar.gz /tmp/janus.tar.gz
WORKDIR /opt/janus
RUN tar -xzf /tmp/janus.tar.gz --strip-components=1 && rm /tmp/janus.tar.gz \
  && uv sync --frozen --no-dev --no-cache --extra anthropic --extra homeassistant \
  && useradd --uid 10001 --create-home --home-dir /data janus && chown janus /data
USER janus
COPY start.sh /start.sh
ENV JANUS_HOME=/data/home PATH=/opt/janus/.venv/bin:/usr/local/bin:/usr/bin:/bin PYTHONUNBUFFERED=1
CMD ["bash", "/start.sh"]
