#!/bin/bash
# Runs inside the throwaway container: a read-only-looking sshd with one user and a command log. No network is used.
set -e
useradd -m -s /bin/sh ops
usermod -p '*' ops
mkdir -p /home/ops/.ssh /run/sshd
install -m 600 -o ops -g ops /t14/key.pub /home/ops/.ssh/authorized_keys
chown ops:ops /home/ops/.ssh && chmod 700 /home/ops/.ssh
install -m 755 /t14/logged-shell.sh /usr/local/bin/logged-shell
install -m 644 /t14/sshd_config /etc/ssh/sshd_config.d/clawai-test.conf
: > /var/log/ssh-commands && chmod 666 /var/log/ssh-commands
exec /usr/sbin/sshd -D -e
