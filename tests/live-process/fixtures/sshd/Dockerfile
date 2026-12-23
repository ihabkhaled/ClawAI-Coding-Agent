FROM alpine:latest
RUN apk add --no-cache openssh-server procps iproute2 \
 && ssh-keygen -A \
 && adduser -D -s /bin/sh ops \
 && passwd -u ops \
 && mkdir -p /home/ops/.ssh && chown ops:ops /home/ops/.ssh && chmod 700 /home/ops/.ssh
# Stand-ins for the tools a minimal image does not have. Each one only prints; none can change anything.
RUN printf '#!/bin/sh\necho "systemctl-shim $*"\n' > /usr/local/bin/systemctl \
 && printf '#!/bin/sh\necho "journalctl-shim $*"\n' > /usr/local/bin/journalctl \
 && printf '#!/bin/sh\necho "docker-shim $*"\n' > /usr/local/bin/docker \
 && chmod +x /usr/local/bin/*
COPY sshd_config /etc/ssh/sshd_config.d/clawai-test.conf
COPY logged-shell.sh /usr/local/bin/logged-shell
RUN chmod +x /usr/local/bin/logged-shell && touch /var/log/ssh-commands && chmod 666 /var/log/ssh-commands
EXPOSE 22
CMD ["/usr/sbin/sshd", "-D", "-e"]
